import { Collapse, Icon, Spinner, Tag } from "@blueprintjs/core";
import type { IconName } from "@blueprintjs/icons";
import { type ReactNode, useEffect, useState } from "react";
import { getAudit, getInstance, getInstances } from "../api.ts";
import {
  type AnalyzedBatch,
  parseCurve,
  targetAtDay,
} from "../batchAnalysis.ts";
import type { AuditEntry, InstanceDetail } from "../types.ts";

interface Props {
  batchId: string;
  analyzed: AnalyzedBatch | undefined;
  nowMs: number;
}

interface Data {
  detail: InstanceDetail;
  tankMaintenance: Record<string, unknown>[];
  audit: AuditEntry[];
}

function str(v: unknown): string | null {
  return v === null || v === undefined || v === "" ? null : String(v);
}

function fmtDate(v: unknown): string {
  const s = str(v);
  if (!s) return "—";
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleString();
}

function fmtDay(v: unknown): string {
  const s = str(v);
  if (!s) return "—";
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString();
}

// 접이식 섹션.
function Section({
  title,
  icon,
  count,
  defaultOpen = true,
  children,
}: {
  title: string;
  icon: IconName;
  count?: number;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="biw-section">
      <button
        type="button"
        className="biw-section-head"
        onClick={() => setOpen((o) => !o)}
      >
        <Icon icon={open ? "chevron-down" : "chevron-right"} size={14} />
        <Icon icon={icon} size={14} color="#5f6b7c" />
        <span className="biw-section-title">{title}</span>
        {count !== undefined && (
          <Tag minimal round>
            {count}
          </Tag>
        )}
      </button>
      <Collapse isOpen={open}>
        <div className="biw-section-body">{children}</div>
      </Collapse>
    </div>
  );
}

function KV({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="biw-kv">
      <span className="biw-kv-label">{label}</span>
      <span className="biw-kv-value">{children}</span>
    </div>
  );
}

function AuditRow({ entry }: { entry: AuditEntry }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="biw-audit-row">
      <button
        type="button"
        className="biw-audit-head"
        onClick={() => setOpen((o) => !o)}
      >
        <Icon icon={open ? "chevron-down" : "chevron-right"} size={12} />
        <span className="biw-audit-action">{entry.action ?? "—"}</span>
        <span className="oe-muted biw-audit-actor">{entry.actor ?? "—"}</span>
        <span className="oe-muted biw-audit-time">{fmtDate(entry.createdAt)}</span>
      </button>
      <Collapse isOpen={open}>
        <div className="biw-audit-detail">
          <div className="biw-audit-label">params</div>
          <pre className="oe-json biw-audit-json">
            {JSON.stringify(entry.params, null, 2)}
          </pre>
          <div className="biw-audit-label">result</div>
          <pre className="oe-json biw-audit-json">
            {JSON.stringify(entry.result, null, 2)}
          </pre>
        </div>
      </Collapse>
    </div>
  );
}

export function BatchDetailPanel({ batchId, analyzed, nowMs }: Props) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setData(null);
    setError(null);
    Promise.all([
      getInstance("batch", batchId),
      getInstances("maintenanceLog"),
      getAudit("batch", batchId),
    ])
      .then(([detail, maints, audit]) => {
        const tankId = str(detail.properties.assignedTankId);
        const tankMaintenance = maints.items.filter(
          (m) =>
            m.targetType === "tank" && tankId && str(m.targetId) === tankId,
        );
        setData({ detail, tankMaintenance, audit: audit.entries });
      })
      .catch((e: unknown) => setError((e as Error).message));
  }, [batchId]);

  if (error) return <div className="oe-center">{error}</div>;
  if (!data) {
    return (
      <div className="oe-center">
        <Spinner size={24} />
      </div>
    );
  }

  const { detail, tankMaintenance, audit } = data;
  const p = detail.properties;
  const recipe = detail.links.recipe?.target ?? null;
  const tank = detail.links.assignedTank?.target ?? null;
  const qualityTests = detail.links.qualityTests?.items ?? [];

  const days = analyzed?.daysFermenting ?? null;
  const curve = recipe ? parseCurve(recipe.targetSugarCurve) : [];
  const dayTarget =
    days !== null && curve.length > 0 ? targetAtDay(curve, days) : null;

  // 발효 창: [plannedStart, COURSE_NOW].
  const plannedStartMs = (() => {
    const s = str(p.plannedStart);
    if (!s) return null;
    const t = new Date(s).getTime();
    return Number.isNaN(t) ? null : t;
  })();

  function withinFermentationWindow(m: Record<string, unknown>): boolean {
    if (plannedStartMs === null) return false;
    const raw = m.completedAt ?? m.startedAt;
    const s = str(raw);
    if (!s) return false;
    const t = new Date(s).getTime();
    return !Number.isNaN(t) && t >= plannedStartMs && t <= nowMs;
  }

  return (
    <div className="biw-detail">
      <div className="biw-detail-title">
        <Icon icon="layers" size={16} color="#2d72d2" />
        {batchId}
      </div>

      <Section title="Batch" icon="layers">
        <KV label="Sugar level">{str(p.currentSugarLevel) ?? "—"}</KV>
        <KV label="Temperature">{str(p.currentTemperature) ?? "—"}</KV>
        <KV label="Days fermenting">{str(p.daysFermenting) ?? "—"}</KV>
        <KV label="Planned start">{fmtDay(p.plannedStart)}</KV>
        <KV label="Last operator note">
          {str(p.lastOperatorNote) ?? <span className="oe-muted">—</span>}
        </KV>
      </Section>

      <Section title="Recipe" icon="book">
        {recipe ? (
          <>
            <KV label="Name">{str(recipe.name) ?? "—"}</KV>
            <KV label="Fermentation days">
              {str(recipe.fermentationDays) ?? "—"}
            </KV>
            <KV label="Sensitivity notes">
              {str(recipe.notes) ?? <span className="oe-muted">—</span>}
            </KV>
            <div className="biw-curve">
              {curve.map((pt) => (
                <span key={pt.day} className="biw-curve-pt">
                  d{pt.day}: {pt.value.toFixed(3)}
                </span>
              ))}
            </div>
            {dayTarget !== null && (
              <div className={`biw-curve-target biw-band-${analyzed?.band ?? "none"}`}>
                Target @ day {days}: <strong>{dayTarget.toFixed(3)}</strong>
                {analyzed?.deviation != null && (
                  <span className="biw-curve-delta">
                    {" "}
                    (current {analyzed.current?.toFixed(3)}, Δ
                    {analyzed.deviation >= 0 ? "+" : ""}
                    {analyzed.deviation.toFixed(3)})
                  </span>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="oe-muted">No recipe linked</div>
        )}
      </Section>

      <Section title="Tank + Maintenance" icon="wrench" count={tankMaintenance.length}>
        {tank ? (
          <>
            <KV label="Tank">
              {str(tank.name) ?? str(tank.id) ?? "—"}
              {tank.id ? (
                <span className="oe-muted"> ({str(tank.id)})</span>
              ) : null}
            </KV>
            <KV label="Tank status">{str(tank.status) ?? "—"}</KV>
          </>
        ) : (
          <div className="oe-muted">No tank assigned</div>
        )}
        {tankMaintenance.length > 0 && (
          <div className="biw-maint-list">
            {tankMaintenance.map((m) => (
              <div key={String(m.id)} className="biw-maint-item">
                <div className="biw-maint-top">
                  <span className="biw-maint-type">
                    {str(m.type) ?? "—"} · {str(m.status) ?? "—"}
                  </span>
                  {withinFermentationWindow(m) && (
                    <Tag intent="warning" minimal icon="warning-sign">
                      In fermentation window
                    </Tag>
                  )}
                </div>
                <div className="oe-muted biw-maint-date">
                  {fmtDay(m.startedAt)}
                  {m.completedAt ? ` – ${fmtDay(m.completedAt)}` : ""}
                </div>
                {str(m.notes) && (
                  <div className="biw-maint-notes">{str(m.notes)}</div>
                )}
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Quality Tests" icon="lab-test" count={qualityTests.length}>
        {qualityTests.length === 0 ? (
          <div className="oe-muted">No quality tests</div>
        ) : (
          <div className="biw-qt-list">
            {qualityTests.map((q) => (
              <div key={String(q.id)} className="biw-qt-item">
                <div className="biw-qt-top">
                  <span className="biw-qt-metrics">
                    pH {str(q.pH) ?? "—"} · sugar {str(q.sugarLevel) ?? "—"}
                  </span>
                  <span className="oe-muted">{fmtDay(q.testDate)}</span>
                </div>
                {str(q.notes) && <div className="biw-qt-notes">{str(q.notes)}</div>}
                <div className="oe-muted biw-qt-tester">
                  by {str(q.testedBy) ?? "—"}
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Audit" icon="history" count={audit.length}>
        {audit.length === 0 ? (
          <div className="oe-muted">No audit entries</div>
        ) : (
          <div className="biw-audit-list">
            {audit.map((e, i) => (
              <AuditRow key={i} entry={e} />
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}
