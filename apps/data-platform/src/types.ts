// ontology API 응답 타입.

export interface ObjectType {
  id: string;
  api_name: string;
  name: string;
  description: string | null;
  status: string | null;
  visibility: string | null;
  point_of_contact: string | null;
  edits_enabled: boolean | null;
  schema: unknown;
  datasource_table: string | null;
  instanceCount?: number | null;
}

export interface Property {
  id: string;
  api_name: string;
  name: string;
  object_type_id: string;
  data_type: string | null;
  required: boolean | null;
  is_title: boolean | null;
  is_primary_key: boolean | null;
  datasource_column: string | null;
}

export interface LinkType {
  id: string;
  api_name: string;
  name: string;
  inverse_api_name: string | null;
  inverse_name: string | null;
  source_type_id: string;
  target_type_id: string;
  via_property_id: string | null;
  cardinality: string | null;
}

export interface ActionType {
  id: string;
  api_name: string;
  name: string;
  object_type_id: string | null;
  description: string | null;
  parameter_schema: unknown;
}

export interface TypeBundle {
  objectType: ObjectType;
  properties: Property[];
  links: { outbound: LinkType[]; inbound: LinkType[] };
  actions: ActionType[];
}

export interface TypeListResponse {
  count: number;
  types: ObjectType[];
}

// GET /api/objects/:type — 인스턴스 목록 (행은 property api_name 으로 키잉됨).
export interface InstanceListResponse {
  type: string;
  count: number;
  items: Record<string, unknown>[];
}

// GET /api/objects/:type/:id — 해석된 링크 항목.
export interface ResolvedLink {
  name: string | null;
  direction: "outbound" | "inbound";
  cardinality: string | null;
  objectType: string; // 상대편 오브젝트 타입 api_name
  target?: Record<string, unknown> | null;
  items?: Record<string, unknown>[];
}

export interface InstanceDetail {
  type: string;
  id: string;
  properties: Record<string, unknown>;
  links: Record<string, ResolvedLink>;
}

// GET /api/objects/:type/:id/audit
export interface AuditEntry {
  action: string | null;
  actor: string | null;
  params: unknown;
  result: unknown;
  createdAt: string;
}

export interface AuditResponse {
  type: string;
  id: string;
  count: number;
  entries: AuditEntry[];
}
