import { Card, EditableText, Icon, Tag } from "@blueprintjs/core";
import type { ReactNode } from "react";
import { dataTypeIcon, objectTypeIcon } from "../icons.ts";
import type { ObjectType, TypeBundle } from "../types.ts";

interface Props {
  bundle: TypeBundle;
  typeById: Map<string, ObjectType>;
  onPatch: (patch: { name?: string; description?: string | null }) => void;
}

function titleCase(value: string | null): string {
  if (!value) return "—";
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function SectionCard(props: {
  title: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <Card className="oma-card">
      <div className="oma-section-head">
        <div className="oma-section-title">
          {props.title}
          <Tag round minimal>
            {props.count}
          </Tag>
        </div>
      </div>
      {props.children}
    </Card>
  );
}

// 아웃바운드/인바운드 링크를 하나의 목록으로 평탄화 (그래프 대체).
interface LinkRow {
  key: string;
  label: string;
  direction: string;
  related: ObjectType | undefined;
  cardinality: string | null;
}

function buildLinkRows(
  bundle: TypeBundle,
  typeById: Map<string, ObjectType>,
): LinkRow[] {
  const rows: LinkRow[] = [];
  for (const l of bundle.links.outbound) {
    rows.push({
      key: `out-${l.id}`,
      label: l.name,
      direction: "Outbound",
      related: typeById.get(l.target_type_id),
      cardinality: l.cardinality,
    });
  }
  for (const l of bundle.links.inbound) {
    rows.push({
      key: `in-${l.id}`,
      label: l.inverse_name ?? l.inverse_api_name ?? l.api_name,
      direction: "Inbound",
      related: typeById.get(l.source_type_id),
      cardinality: l.cardinality,
    });
  }
  return rows;
}

function RelatedChip({ type }: { type: ObjectType | undefined }) {
  if (!type) return <span className="oma-item-sub">Unknown</span>;
  return (
    <span className="oma-chip">
      <span className="oma-chip-icon">
        <Icon icon={objectTypeIcon(type.api_name)} size={12} />
      </span>
      {type.name}
    </span>
  );
}

export function ObjectTypeDetail({ bundle, typeById, onPatch }: Props) {
  const ot = bundle.objectType;
  const linkRows = buildLinkRows(bundle, typeById);

  return (
    <div className="oma-main-inner">
      {/* 헤더 */}
      <div className="oma-header">
        <div className="oma-type-icon">
          <Icon icon={objectTypeIcon(ot.api_name)} size={26} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div className="oma-title">
            <EditableText
              defaultValue={ot.name}
              selectAllOnFocus
              confirmOnEnterKey
              onConfirm={(v) => {
                const t = v.trim();
                if (t && t !== ot.name) onPatch({ name: t });
              }}
            />
          </div>
          <div className="oma-subtitle">
            Object type · {ot.instanceCount ?? 0} objects
          </div>
        </div>
      </div>

      {/* 상세 카드 2개 */}
      <div className="oma-row details">
        <Card className="oma-card">
          <div className="oma-kv">
            <div className="oma-kv-label">Description</div>
            <div className="oma-kv-value">
              <EditableText
                className="oma-editable block"
                multiline
                defaultValue={ot.description ?? ""}
                placeholder="Add a description…"
                onConfirm={(v) => {
                  const val = v.trim().length ? v : null;
                  if (val !== ot.description) onPatch({ description: val });
                }}
              />
            </div>

            <div className="oma-kv-label">Point of contact</div>
            <div className="oma-kv-value">
              {ot.point_of_contact ? (
                <Tag minimal round>
                  {ot.point_of_contact}
                </Tag>
              ) : (
                <span className="oma-item-sub">None</span>
              )}
            </div>

            <div className="oma-kv-label">API name</div>
            <div className="oma-kv-value">
              <code className="oma-mono" title={ot.api_name}>
                {ot.api_name}
              </code>
            </div>

            <div className="oma-kv-label">Datasource table</div>
            <div className="oma-kv-value">
              <code className="oma-mono">{ot.datasource_table ?? "—"}</code>
            </div>
          </div>
        </Card>

        <Card className="oma-card">
          <div className="oma-kv">
            <div className="oma-kv-label">Status</div>
            <div className="oma-kv-value">
              <Tag
                minimal
                round
                intent={ot.status === "active" ? "success" : "none"}
              >
                {titleCase(ot.status)}
              </Tag>
            </div>

            <div className="oma-kv-label">Visibility</div>
            <div className="oma-kv-value">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Icon icon="eye-open" size={14} color="#5f6b7c" />
                {titleCase(ot.visibility)}
              </span>
            </div>

            <div className="oma-kv-label">Edits</div>
            <div className="oma-kv-value">
              <Tag minimal round>
                {ot.edits_enabled ? "Enabled" : "Disabled"}
              </Tag>
            </div>

            <div className="oma-kv-label">ID</div>
            <div className="oma-kv-value">
              <code className="oma-mono" title={ot.id}>
                {ot.id}
              </code>
            </div>
          </div>
        </Card>
      </div>

      {/* Properties + Action types */}
      <div className="oma-row even">
        <SectionCard title="Properties" count={bundle.properties.length}>
          <div className="oma-list">
            {bundle.properties.map((p) => (
              <div className="oma-item" key={p.id}>
                <div className="oma-item-tile">
                  <Icon icon={dataTypeIcon(p.data_type)} size={14} />
                </div>
                <span className="oma-item-name">{p.name}</span>
                {p.is_title && (
                  <Tag
                    minimal
                    round
                    style={{ background: "#d4f1e0", color: "#1c6e42" }}
                  >
                    Title
                  </Tag>
                )}
                {p.is_primary_key && (
                  <Tag
                    minimal
                    round
                    style={{ background: "#e5e1f7", color: "#5642a6" }}
                  >
                    Primary key
                  </Tag>
                )}
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard title="Action types" count={bundle.actions.length}>
          {bundle.actions.length === 0 ? (
            <div className="oma-empty">No action types</div>
          ) : (
            <div className="oma-list">
              {bundle.actions.map((a) => (
                <div className="oma-item" key={a.id}>
                  <div className="oma-item-tile">
                    <Icon icon="edit" size={14} />
                  </div>
                  <div style={{ minWidth: 0, flex: "1 1 auto" }}>
                    <div className="oma-item-name">{a.name}</div>
                    {a.description && (
                      <div className="oma-item-sub">{a.description}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>

      {/* Link types (그래프 대신 목록) */}
      <div className="oma-row">
        <SectionCard title="Link types" count={linkRows.length}>
          {linkRows.length === 0 ? (
            <div className="oma-empty">No link types</div>
          ) : (
            <div className="oma-list">
              {linkRows.map((row) => (
                <div className="oma-item" key={row.key}>
                  <div className="oma-item-tile">
                    <Icon
                      icon={
                        row.direction === "Outbound"
                          ? "arrow-right"
                          : "arrow-left"
                      }
                      size={14}
                    />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div className="oma-item-name">{row.label}</div>
                    <div className="oma-item-sub">{row.direction}</div>
                  </div>
                  <div className="oma-link-right">
                    <RelatedChip type={row.related} />
                    {row.cardinality && <Tag minimal>{row.cardinality}</Tag>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
