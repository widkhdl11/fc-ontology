import { Button, Card, Icon, Spinner, Tooltip } from "@blueprintjs/core";
import { useEffect, useState } from "react";
import { getInstance, getTypeBundle } from "../api.ts";
import { formatValue } from "../format.tsx";
import { dataTypeIcon, objectTypeIcon } from "../icons.ts";
import type {
  ActionType,
  InstanceDetail,
  ObjectType,
  Property,
} from "../types.ts";
import { ActionDialog } from "./ActionDialog.tsx";

interface Props {
  type: string;
  id: string;
  canBack: boolean;
  onBack: () => void;
  onOpenLink: (type: string, id: string) => void;
}

interface State {
  objectType: ObjectType;
  properties: Property[];
  actions: ActionType[];
  titleKey: string;
  detail: InstanceDetail;
}

export function ObjectDetail({ type, id, canBack, onBack, onOpenLink }: Props) {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 액션 다이얼로그 대상 + 액션 성공 후 상세 새로고침용 nonce.
  const [activeAction, setActiveAction] = useState<ActionType | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // 네비게이션(type/id 변경) 시에만 화면을 비운다. 액션 후 새로고침(reloadNonce)
  // 때는 기존 화면을 유지해 액션 다이얼로그의 결과 콜아웃이 사라지지 않게 한다.
  useEffect(() => {
    setState(null);
  }, [type, id]);

  useEffect(() => {
    setError(null);
    Promise.all([getTypeBundle(type), getInstance(type, id)])
      .then(([bundle, detail]) => {
        setState({
          objectType: bundle.objectType,
          properties: bundle.properties,
          actions: bundle.actions,
          titleKey: bundle.properties.find((p) => p.is_title)?.api_name ?? "id",
          detail,
        });
      })
      .catch((e: unknown) => setError((e as Error).message));
  }, [type, id, reloadNonce]);

  if (error) return <div className="oe-center">{error}</div>;
  if (!state) {
    return (
      <div className="oe-center">
        <Spinner />
      </div>
    );
  }

  const { objectType, properties, actions, titleKey, detail } = state;
  const title = String(detail.properties[titleKey] ?? detail.id);
  const linkEntries = Object.entries(detail.links);

  return (
    <div className="oe-content-inner">
      {/* 액션 스트립 */}
      <div className="oe-actionbar">
        <Button
          minimal
          icon="arrow-left"
          onClick={onBack}
          disabled={!canBack}
          text="Back"
        />
        <div className="oe-actions">
          {actions.map((a) => (
            <Tooltip
              key={a.id}
              content={a.description ?? a.api_name}
              placement="bottom"
            >
              <Button
                outlined
                icon="flash"
                text={a.name}
                onClick={() => setActiveAction(a)}
              />
            </Tooltip>
          ))}
        </div>
      </div>

      {/* 헤더 */}
      <div className="oma-header">
        <div className="oma-type-icon">
          <Icon icon={objectTypeIcon(objectType.api_name)} size={26} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div className="oma-title">{title}</div>
          <div className="oma-subtitle">{objectType.name}</div>
        </div>
      </div>

      {/* 2단 레이아웃: Properties | Links */}
      <div className="oe-cols">
        <Card className="oma-card">
          <div className="oma-section-head">
            <div className="oma-section-title">Properties</div>
          </div>
          <div className="oma-kv">
            {properties.map((p) => (
              <div className="oe-prop-row" key={p.id}>
                <div className="oe-prop-label">
                  <Icon
                    icon={dataTypeIcon(p.data_type)}
                    size={13}
                    color="#8f99a8"
                  />
                  {p.name}
                </div>
                <div className="oe-prop-value">
                  {formatValue(detail.properties[p.api_name], p.data_type)}
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="oma-card">
          <div className="oma-section-head">
            <div className="oma-section-title">Links</div>
          </div>
          {linkEntries.length === 0 ? (
            <div className="oma-empty">No links</div>
          ) : (
            <div className="oe-link-groups">
              {linkEntries.map(([key, link]) => {
                const objects =
                  link.items ?? (link.target ? [link.target] : []);
                return (
                  <div className="oe-link-group" key={key}>
                    <div className="oe-link-grouptitle">
                      {link.name ?? key}
                      <span className="oe-link-count">{objects.length}</span>
                    </div>
                    {objects.length === 0 ? (
                      <div className="oma-empty">None</div>
                    ) : (
                      <div className="oe-link-items">
                        {objects.map((o, i) => {
                          const oid = String(o.id ?? "");
                          const label = String(o.name ?? o.id ?? "—");
                          return (
                            <button
                              type="button"
                              className="oe-link-chip"
                              key={oid || i}
                              onClick={() => onOpenLink(link.objectType, oid)}
                            >
                              <span className="oma-chip-icon">
                                <Icon
                                  icon={objectTypeIcon(link.objectType)}
                                  size={12}
                                />
                              </span>
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {activeAction && (
        <ActionDialog
          action={activeAction}
          type={type}
          id={id}
          onClose={() => setActiveAction(null)}
          onSuccess={() => setReloadNonce((n) => n + 1)}
        />
      )}
    </div>
  );
}
