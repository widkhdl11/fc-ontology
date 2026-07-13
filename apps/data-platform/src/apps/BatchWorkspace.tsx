import {
  Card,
  HTMLSelect,
  HTMLTable,
  Icon,
  Spinner,
  Switch,
  Tag,
} from "@blueprintjs/core";
import type { IconName } from "@blueprintjs/icons";
import { useEffect, useMemo, useState } from "react";
import { getInstances } from "../api.ts";
import {
  type AnalyzedBatch,
  analyzeBatches,
  courseNowMs,
} from "../batchAnalysis.ts";
import { BatchDetailPanel } from "../components/BatchDetailPanel.tsx";
import { objectTypeIcon } from "../icons.ts";

interface MetricCardProps {
  icon: IconName;
  value: number;
  label: string;
  sublabel: string;
  intent?: "danger" | "warning" | "none";
}

function MetricCard({ icon, value, label, sublabel, intent }: MetricCardProps) {
  return (
    <Card className={`biw-metric biw-metric-${intent ?? "none"}`}>
      <div className="biw-metric-icon">
        <Icon icon={icon} size={20} />
      </div>
      <div className="biw-metric-body">
        <div className="biw-metric-value">{value}</div>
        <div className="biw-metric-label">{label}</div>
        <div className="biw-metric-sub">{sublabel}</div>
      </div>
    </Card>
  );
}

function SugarCell({ b }: { b: AnalyzedBatch }) {
  if (b.current === null) return <span className="oe-muted">—</span>;
  return (
    <div className="biw-sugar">
      <span className={`biw-sugar-val biw-band-${b.band}`}>
        {b.current.toFixed(3)}
      </span>
      {b.target !== null && b.deviation !== null && (
        <span className="oe-muted biw-sugar-sub">
          tgt {b.target.toFixed(3)} · Δ{b.deviation >= 0 ? "+" : ""}
          {b.deviation.toFixed(3)}
        </span>
      )}
    </div>
  );
}

interface Props {
  onSelect?: (id: string) => void;
}

export function BatchWorkspace(_props: Props) {
  const [rows, setRows] = useState<AnalyzedBatch[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 필터 + 선택 상태.
  const [statusFilter, setStatusFilter] = useState("all");
  const [tankFilter, setTankFilter] = useState("all");
  const [behindOnly, setBehindOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      getInstances("batch"),
      getInstances("recipe"),
      getInstances("tank"),
      getInstances("maintenanceLog"),
    ])
      .then(([batches, recipes, tanks, maints]) => {
        setRows(
          analyzeBatches(
            batches.items,
            recipes.items,
            tanks.items,
            maints.items,
            courseNowMs(),
          ),
        );
      })
      .catch((e: unknown) => setError((e as Error).message));
  }, []);

  const metrics = useMemo(() => {
    const list = rows ?? [];
    const fermenting = list.filter((b) => b.status === "fermenting");
    return {
      fermenting: fermenting.length,
      behind: fermenting.filter((b) => b.behind).length,
      recentMaint: fermenting.filter((b) => b.recentTankMaintenance).length,
    };
  }, [rows]);

  const statusOptions = useMemo(() => {
    const s = new Set((rows ?? []).map((b) => b.status).filter(Boolean));
    return ["all", ...Array.from(s).sort()] as string[];
  }, [rows]);

  const tankOptions = useMemo(() => {
    const t = new Set((rows ?? []).map((b) => b.tankId).filter(Boolean));
    return ["all", ...Array.from(t).sort()] as string[];
  }, [rows]);

  const filtered = useMemo(() => {
    return (rows ?? []).filter((b) => {
      if (statusFilter !== "all" && b.status !== statusFilter) return false;
      if (tankFilter !== "all" && b.tankId !== tankFilter) return false;
      if (behindOnly && !b.behind) return false;
      return true;
    });
  }, [rows, statusFilter, tankFilter, behindOnly]);

  const select = (id: string) => {
    setSelectedId(id);
    _props.onSelect?.(id);
  };

  return (
    <div className="biw">
      <div className="biw-inner">
        <div className="biw-header">
          <div className="oma-type-icon">
            <Icon icon="dashboard" size={24} />
          </div>
          <div>
            <div className="oma-title">Batch Investigation</div>
            <div className="oma-subtitle">
              Fermentation health across active batches
            </div>
          </div>
        </div>

        {error ? (
          <div className="oe-center">{error}</div>
        ) : !rows ? (
          <div className="oe-center">
            <Spinner />
          </div>
        ) : (
          <>
            {/* 상단 지표 카드 */}
            <div className="biw-metrics">
              <MetricCard
                icon="layers"
                value={metrics.fermenting}
                label="Fermenting Batches"
                sublabel="Active fermentation"
              />
              <MetricCard
                icon="warning-sign"
                value={metrics.behind}
                label="Behind Target"
                sublabel="≥ 0.008 above target curve"
                intent={metrics.behind > 0 ? "danger" : "none"}
              />
              <MetricCard
                icon="wrench"
                value={metrics.recentMaint}
                label="Recent Tank Maintenance"
                sublabel="Tank serviced in last 7 days"
                intent={metrics.recentMaint > 0 ? "warning" : "none"}
              />
            </div>

            {/* 좌: 배치 테이블 / 우: 상세 플레이스홀더 */}
            <div className="biw-split">
              <Card className="biw-left oma-card">
                <div className="biw-filters">
                  <label className="biw-filter">
                    <span>Status</span>
                    <HTMLSelect
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.currentTarget.value)}
                    >
                      {statusOptions.map((s) => (
                        <option key={s} value={s}>
                          {s === "all" ? "All statuses" : s}
                        </option>
                      ))}
                    </HTMLSelect>
                  </label>
                  <label className="biw-filter">
                    <span>Tank</span>
                    <HTMLSelect
                      value={tankFilter}
                      onChange={(e) => setTankFilter(e.currentTarget.value)}
                    >
                      {tankOptions.map((t) => (
                        <option key={t} value={t}>
                          {t === "all" ? "All tanks" : t}
                        </option>
                      ))}
                    </HTMLSelect>
                  </label>
                  <Switch
                    className="biw-behind-toggle"
                    checked={behindOnly}
                    label="Behind target only"
                    onChange={(e) => setBehindOnly(e.currentTarget.checked)}
                  />
                  <span className="biw-count">{filtered.length} batches</span>
                </div>

                <HTMLTable interactive striped className="oe-table biw-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Recipe</th>
                      <th>Sugar vs target</th>
                      <th>Days</th>
                      <th>Tank</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((b) => (
                      <tr
                        key={b.id}
                        onClick={() => select(b.id)}
                        className={b.id === selectedId ? "biw-row-selected" : ""}
                      >
                        <td>
                          <span className="oe-cell-title">
                            <Icon
                              icon={objectTypeIcon("batch")}
                              size={14}
                              color="#5f6b7c"
                            />
                            {b.id}
                          </span>
                        </td>
                        <td>{b.recipeName ?? b.recipeId ?? "—"}</td>
                        <td>
                          <SugarCell b={b} />
                        </td>
                        <td>{b.daysFermenting ?? "—"}</td>
                        <td>
                          {b.tankName ?? b.tankId ?? (
                            <span className="oe-muted">—</span>
                          )}
                          {b.recentTankMaintenance && (
                            <Icon
                              icon="wrench"
                              size={12}
                              color="#c87619"
                              title="Tank serviced in last 7 days"
                              style={{ marginLeft: 6 }}
                            />
                          )}
                        </td>
                        <td>
                          <Tag minimal round>
                            {b.status ?? "—"}
                          </Tag>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </HTMLTable>
                {filtered.length === 0 && (
                  <div className="oma-empty">No batches match the filters</div>
                )}
              </Card>

              <Card className="biw-right oma-card">
                {selectedId ? (
                  <BatchDetailPanel
                    key={selectedId}
                    batchId={selectedId}
                    analyzed={rows.find((b) => b.id === selectedId)}
                    nowMs={courseNowMs()}
                  />
                ) : (
                  <>
                    <div className="oma-section-title">Batch detail</div>
                    <div className="biw-placeholder">
                      <Icon icon="area-of-interest" size={28} color="#c1c8d0" />
                      <p className="oe-muted">Select a batch to inspect.</p>
                    </div>
                  </>
                )}
              </Card>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
