// buildSchemaBlock — 온톨로지 메타데이터를 사람이 읽기 좋은 스키마 설명 문자열로
// 조립한다. runAgent 가 이 문자열을 <ontology-schema> 태그로 감싸 시스템 프롬프트
// 맨 앞에 주입해, 에이전트가 어떤 오브젝트 타입/프로퍼티/링크/액션을 다룰 수 있는지
// 미리 알게 한다.
//
// 데이터 출처(온톨로지 서버 메타 라우트):
//   GET /api/objects/meta/types        — 전체 타입 목록(+인스턴스 개수)
//   GET /api/objects/meta/types/:type  — 한 타입의 프로퍼티/링크/액션 번들
// 목록 엔드포인트에는 프로퍼티/링크/액션이 없으므로 타입별 상세를 이어서 가져온다.

import { ONTOLOGY_URL } from "../config.ts";

interface ObjectTypeMeta {
  id: string;
  api_name: string;
  name: string;
  description: string | null;
  instanceCount: number | null;
}

interface PropertyMeta {
  api_name: string;
  name: string;
  data_type: string | null;
  is_primary_key: boolean | null;
  required: boolean | null;
}

interface LinkMeta {
  api_name: string;
  name: string;
  inverse_api_name: string | null;
  inverse_name: string | null;
  cardinality: string | null;
  source_type_id: string;
  target_type_id: string;
}

interface ActionMeta {
  api_name: string;
  name: string;
  description: string | null;
}

interface TypeBundle {
  objectType: ObjectTypeMeta;
  properties: PropertyMeta[];
  links: { outbound: LinkMeta[]; inbound: LinkMeta[] };
  actions: ActionMeta[];
}

function formatType(b: TypeBundle, idToApiName: Map<string, string>): string {
  const ot = b.objectType;
  const lines: string[] = [];

  const count = ot.instanceCount != null ? ` — ${ot.instanceCount} instances` : "";
  lines.push(`## ${ot.name} (api_name: ${ot.api_name})${count}`);
  if (ot.description) lines.push(ot.description);

  if (b.properties.length > 0) {
    lines.push("Properties:");
    for (const p of b.properties) {
      const pk = p.is_primary_key ? " [primary key]" : "";
      const req = p.required ? " (required)" : "";
      lines.push(`  - ${p.api_name}: ${p.data_type ?? "unknown"}${pk}${req}`);
    }
  }

  if (b.links.outbound.length > 0 || b.links.inbound.length > 0) {
    lines.push("Links:");
    for (const l of b.links.outbound) {
      const target = idToApiName.get(l.target_type_id) ?? "?";
      lines.push(`  - ${l.api_name} → ${target} (${l.cardinality ?? "?"}, outbound)`);
    }
    for (const l of b.links.inbound) {
      const source = idToApiName.get(l.source_type_id) ?? "?";
      const label = l.inverse_api_name ?? `${l.api_name}_inbound`;
      lines.push(`  - ${label} → ${source} (${l.cardinality ?? "?"}, inbound)`);
    }
  }

  if (b.actions.length > 0) {
    lines.push("Actions:");
    for (const a of b.actions) {
      lines.push(`  - ${a.api_name}${a.description ? `: ${a.description}` : ""}`);
    }
  }

  return lines.join("\n");
}

export async function buildSchemaBlock(
  ontologyUrl: string = ONTOLOGY_URL,
): Promise<string> {
  const base = ontologyUrl.replace(/\/+$/, "");

  const typesRes = await fetch(`${base}/api/objects/meta/types`);
  if (!typesRes.ok) {
    throw new Error(`GET /meta/types failed: HTTP ${typesRes.status}`);
  }
  const typesJson = (await typesRes.json()) as { types?: ObjectTypeMeta[] };
  const types = typesJson.types ?? [];

  const idToApiName = new Map<string, string>();
  for (const t of types) idToApiName.set(t.id, t.api_name);

  const sections: string[] = [];
  for (const t of types) {
    const detailRes = await fetch(
      `${base}/api/objects/meta/types/${encodeURIComponent(t.api_name)}`,
    );
    if (!detailRes.ok) continue;
    const detail = (await detailRes.json()) as TypeBundle;
    sections.push(formatType(detail, idToApiName));
  }

  const header = `Ontology schema (${types.length} object types). All queries use api_name (never the display name). Use the get_object and query_objects tools to read instances of these types.`;

  return [header, ...sections].join("\n\n");
}
