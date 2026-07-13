import { type Generated, Kysely, PostgresDialect, type Selectable } from "kysely";
import pg from "pg";

// ---------------------------------------------------------------------------
// 메타데이터(온톨로지) 층 테이블 — **스키마 비의존**.
//
// 이 테이블들은 어떤 인스턴스 스키마에서도 정확히 같은 형태를 가진다. 그래서
// bare key(`object_type` 등)로 선언하고 런타임에 `db.withSchema('<schema>')`로
// 대상 스키마를 지정한다. 이렇게 하면 여러 스키마의 메타데이터를 하나의 타입
// 정의로 컴파일타임 타이핑하면서 재사용할 수 있다.
//
// pg 타입 매핑: text/uuid/numeric → string, integer → number,
// boolean → boolean, timestamptz → Date, jsonb → unknown, text[] → string[].
// ---------------------------------------------------------------------------

export interface ObjectTypeTable {
  id: Generated<string>;
  api_name: string;
  name: string;
  description: string | null;
  status: string | null;
  visibility: string | null;
  point_of_contact: string | null;
  edits_enabled: boolean | null;
  schema: unknown | null;
  datasource_table: string | null;
}

export interface PropertyTable {
  id: Generated<string>;
  api_name: string;
  name: string;
  object_type_id: string;
  data_type: string | null;
  required: boolean | null;
  is_title: boolean | null;
  is_primary_key: boolean | null;
  datasource_column: string | null;
}

export interface LinkTable {
  id: Generated<string>;
  api_name: string;
  name: string;
  inverse_api_name: string | null;
  inverse_name: string | null;
  source_type_id: string;
  target_type_id: string;
  via_property_id: string | null;
  cardinality: string | null;
}

export interface ActionTypeTable {
  id: Generated<string>;
  api_name: string;
  name: string;
  object_type_id: string | null;
  description: string | null;
  parameter_schema: unknown | null;
}

export interface AuditLogTable {
  id: Generated<string>;
  action_type_id: string | null;
  action_api_name: string | null;
  target_type_id: string | null;
  target_type_api_name: string | null;
  target_id: string | null;
  actor: string | null;
  params: unknown | null;
  result: unknown | null;
  created_at: Generated<Date>;
}

// ---------------------------------------------------------------------------
// 인스턴스 층 테이블 — **스키마 프리픽스** key(`manufacturing.<table>`).
//
// 실제 도메인 데이터. PK/FK 는 도메인 의미를 담은 TEXT. 스키마를 key 에 박아
// 두면 `db.selectFrom('manufacturing.batch')` 가 컬럼 단위로 타입 안전해진다.
// ---------------------------------------------------------------------------

export interface TankTable {
  id: string;
  name: string | null;
  capacity: string | null;
  status: string | null;
  current_temperature: string | null;
  commissioned_at: Date | null;
}

export interface LineTable {
  id: string;
  name: string | null;
  status: string | null;
  commissioned_at: Date | null;
}

export interface BatchTable {
  id: string;
  recipe_id: string | null;
  target_volume: string | null;
  status: string | null;
  planned_start: Date | null;
  current_sugar_level: string | null;
  current_temperature: string | null;
  days_fermenting: number | null;
  assigned_tank_id: string | null;
  assigned_operator_id: string | null;
  last_operator_note: string | null;
}

export interface BottlingRunTable {
  id: string;
  batch_id: string | null;
  line_id: string | null;
  planned_start: Date | null;
  status: string | null;
  assigned_operator_id: string | null;
}

export interface MaintenanceLogTable {
  id: string;
  target_type: string | null;
  target_id: string | null;
  type: string | null;
  status: string | null;
  planned_at: Date | null;
  started_at: Date | null;
  completed_at: Date | null;
  notes: string | null;
}

export interface OperatorTable {
  id: string;
  name: string | null;
  certifications: string[] | null;
  shift: string | null;
}

export interface RecipeTable {
  id: string;
  name: string | null;
  target_sugar_curve: unknown | null;
  fermentation_days: number | null;
  required_ingredients: string[] | null;
  notes: string | null;
}

export interface QualityTestTable {
  id: string;
  batch_id: string | null;
  test_date: Date | null;
  ph: string | null;
  sugar_level: string | null;
  notes: string | null;
  tested_by: string | null;
}

export interface Database {
  // 메타데이터 (스키마 비의존 — withSchema 로 대상 스키마 지정)
  object_type: ObjectTypeTable;
  property: PropertyTable;
  link: LinkTable;
  action_type: ActionTypeTable;
  audit_log: AuditLogTable;
  // 인스턴스 (스키마 프리픽스)
  "manufacturing.tank": TankTable;
  "manufacturing.line": LineTable;
  "manufacturing.batch": BatchTable;
  "manufacturing.bottling_run": BottlingRunTable;
  "manufacturing.maintenance_log": MaintenanceLogTable;
  "manufacturing.operator": OperatorTable;
  "manufacturing.recipe": RecipeTable;
  "manufacturing.quality_test": QualityTestTable;
}

// 조회 결과 편의 타입.
export type ObjectTypeRow = Selectable<ObjectTypeTable>;
export type PropertyRow = Selectable<PropertyTable>;
export type LinkRow = Selectable<LinkTable>;
export type ActionTypeRow = Selectable<ActionTypeTable>;

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error(
    "DATABASE_URL이 설정되지 않았습니다. 워크스페이스 루트의 .env 파일을 확인하세요.",
  );
}

const dialect = new PostgresDialect({
  // 모든 쿼리가 스키마로 완전히 정규화된다(메타데이터는 withSchema, 인스턴스는
  // sql.id(schema, table)). 따라서 search_path 를 건드리지 않는다 — Neon 풀러는
  // 어차피 `options` 시작 파라미터를 거부한다.
  pool: new pg.Pool({ connectionString }),
});

export const db = new Kysely<Database>({ dialect });
