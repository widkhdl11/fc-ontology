import { Tag } from "@blueprintjs/core";
import type { ReactNode } from "react";

// property.data_type 에 따라 값을 표시용으로 포맷한다.
export function formatValue(value: unknown, dataType: string | null): ReactNode {
  if (value === null || value === undefined || value === "") {
    return <span className="oe-muted">—</span>;
  }

  switch (dataType) {
    case "timestamptz": {
      const d = new Date(String(value));
      return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
    }
    case "boolean":
      return value ? "Yes" : "No";
    case "text[]":
      return Array.isArray(value) ? (
        <span className="oe-tags">
          {value.map((v, i) => (
            <Tag key={i} minimal round>
              {String(v)}
            </Tag>
          ))}
        </span>
      ) : (
        String(value)
      );
    case "jsonb":
      return (
        <code className="oe-json">
          {JSON.stringify(value, null, 0)}
        </code>
      );
    case "numeric":
    case "integer":
      return String(value);
    default:
      return String(value);
  }
}
