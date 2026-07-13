import {
  Button,
  Callout,
  Classes,
  Dialog,
  FormGroup,
  HTMLSelect,
  InputGroup,
  NumericInput,
} from "@blueprintjs/core";
import { DateInput } from "@blueprintjs/datetime";
import { ko } from "date-fns/locale";
import { useState } from "react";
import { invokeAction } from "../api.ts";
import type { ActionType } from "../types.ts";

// parameter_schema(JSON Schema)의 개별 프로퍼티.
interface JsonProp {
  type?: string;
  format?: string;
  enum?: unknown[];
  title?: string;
  description?: string;
}
interface ParameterSchema {
  type?: string;
  properties?: Record<string, JsonProp>;
  required?: string[];
}

type FieldKind = "datetime" | "enum" | "number" | "string";

function fieldKind(prop: JsonProp): FieldKind {
  if (Array.isArray(prop.enum)) return "enum";
  if (prop.format === "date-time" || prop.format === "datetime") return "datetime";
  if (prop.type === "number" || prop.type === "integer") return "number";
  return "string";
}

// camelCase / snake_case → 사람이 읽는 라벨.
function humanize(key: string): string {
  const s = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

interface Props {
  action: ActionType;
  type: string;
  id: string;
  onClose: () => void;
  onSuccess: () => void; // 상세 뷰 새로고침
}

export function ActionDialog({ action, type, id, onClose, onSuccess }: Props) {
  const schema = (action.parameter_schema ?? {}) as ParameterSchema;
  const fields = Object.entries(schema.properties ?? {});
  const required = new Set(schema.required ?? []);

  const [values, setValues] = useState<Record<string, unknown>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<unknown>(null);

  const setField = (key: string, value: unknown) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  const isEmpty = (v: unknown) => v === undefined || v === null || v === "";
  const missingRequired = [...required].filter((k) => isEmpty(values[k]));

  const submit = () => {
    setSubmitting(true);
    setError(null);
    // 요청 본문 = 액션 파라미터 객체 그대로 (핸들러가 기대하는 형식).
    // datetime 은 RFC3339(초 포함) ISO 로 정규화한다 — DateInput 이 분 단위일 때
    // 초를 빼먹어 JSON Schema 의 date-time format 검증에 실패하는 것을 방지.
    const params: Record<string, unknown> = {};
    for (const [key, prop] of fields) {
      const raw = values[key];
      if (isEmpty(raw)) continue;
      if (fieldKind(prop) === "datetime") {
        const d = new Date(raw as string);
        params[key] = Number.isNaN(d.getTime()) ? raw : d.toISOString();
      } else {
        params[key] = raw;
      }
    }
    invokeAction(type, id, action.api_name, params)
      .then((res) => {
        setResult(res.result);
        onSuccess();
      })
      .catch((e: unknown) => setError((e as Error).message))
      .finally(() => setSubmitting(false));
  };

  const renderField = (key: string, prop: JsonProp) => {
    const value = values[key];
    switch (fieldKind(prop)) {
      case "datetime":
        return (
          <DateInput
            value={(value as string) ?? null}
            onChange={(d) => setField(key, d)}
            locale={ko}
            timePrecision="minute"
            placeholder="날짜와 시간 선택"
            closeOnSelection={false}
            fill
          />
        );
      case "enum":
        return (
          <HTMLSelect
            fill
            value={(value as string) ?? ""}
            onChange={(e) => setField(key, e.currentTarget.value)}
          >
            <option value="" disabled>
              Select…
            </option>
            {(prop.enum ?? []).map((opt, i) => (
              <option key={i} value={String(opt)}>
                {String(opt)}
              </option>
            ))}
          </HTMLSelect>
        );
      case "number":
        return (
          <NumericInput
            fill
            value={value === undefined ? "" : (value as number)}
            onValueChange={(n) =>
              setField(key, Number.isNaN(n) ? undefined : n)
            }
          />
        );
      default:
        return (
          <InputGroup
            fill
            value={(value as string) ?? ""}
            onChange={(e) => setField(key, e.currentTarget.value)}
          />
        );
    }
  };

  return (
    <Dialog isOpen title={action.name} icon="flash" onClose={onClose}>
      <div className={Classes.DIALOG_BODY}>
        {action.description && (
          <p className="oe-muted" style={{ marginTop: 0 }}>
            {action.description}
          </p>
        )}

        {result != null ? (
          <Callout intent="success" icon="tick-circle" title="Action completed">
            <pre className="oe-result">{JSON.stringify(result, null, 2)}</pre>
          </Callout>
        ) : (
          <>
            {fields.length === 0 && (
              <p className="oe-muted">This action takes no parameters.</p>
            )}
            {fields.map(([key, prop]) => (
              <FormGroup
                key={key}
                label={prop.title ?? humanize(key)}
                labelInfo={required.has(key) ? "(required)" : undefined}
                helperText={prop.description}
              >
                {renderField(key, prop)}
              </FormGroup>
            ))}
            {error && (
              <Callout intent="danger" icon="error" style={{ marginTop: 8 }}>
                {error}
              </Callout>
            )}
          </>
        )}
      </div>

      <div className={Classes.DIALOG_FOOTER}>
        <div className={Classes.DIALOG_FOOTER_ACTIONS}>
          {result != null ? (
            <Button intent="primary" onClick={onClose}>
              Close
            </Button>
          ) : (
            <>
              <Button onClick={onClose}>Cancel</Button>
              <Button
                intent="primary"
                loading={submitting}
                disabled={missingRequired.length > 0}
                onClick={submit}
              >
                Run action
              </Button>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}
