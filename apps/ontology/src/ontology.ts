import { sql } from "kysely";
import {
  db,
  type LinkRow,
  type ObjectTypeRow,
  type PropertyRow,
} from "./db.ts";

// ---------------------------------------------------------------------------
// 스키마 / 식별자 검증 — 주입(injection) 방지의 1차 방어선.
//
// 인스턴스 데이터를 담는 스키마는 화이트리스트로만 허용한다. 동적 SQL 에 들어가는
// 식별자(스키마·테이블·컬럼)는 모두 이 검사를 통과해야 하고, 실제 SQL 조립 시에도
// sql.id / sql.ref 로 quoting 한다. 사용자 입력 값은 항상 바인드 파라미터로만
// 전달한다(문자열 이어붙이기 금지).
// ---------------------------------------------------------------------------

export const INSTANCE_SCHEMAS = ["manufacturing"] as const;
export type InstanceSchema = (typeof INSTANCE_SCHEMAS)[number];
export const DEFAULT_INSTANCE_SCHEMA: InstanceSchema = "manufacturing";

export function isInstanceSchema(value: string): value is InstanceSchema {
  return (INSTANCE_SCHEMAS as readonly string[]).includes(value);
}

const SAFE_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function assertSafeIdentifier(id: string): string {
  if (!SAFE_IDENTIFIER.test(id)) {
    throw new Error(`Unsafe SQL identifier rejected: ${id}`);
  }
  return id;
}

// ---------------------------------------------------------------------------
// 메타데이터 로더 — 특정 스키마에 바인딩된 조회 헬퍼 묶음.
// 조회는 언제나 api_name(불변 식별자)으로 하고, 표시용 name 으로는 하지 않는다.
// ---------------------------------------------------------------------------

export function ontologyFor(schema: InstanceSchema) {
  // 메타데이터 테이블은 스키마 비의존이라 withSchema 로 대상 스키마를 지정한다.
  const meta = db.withSchema(schema);

  return {
    schema,

    getObjectTypeByApiName(apiName: string): Promise<ObjectTypeRow | undefined> {
      return meta
        .selectFrom("object_type")
        .selectAll()
        .where("api_name", "=", apiName)
        .executeTakeFirst();
    },

    getObjectTypeById(id: string): Promise<ObjectTypeRow | undefined> {
      return meta
        .selectFrom("object_type")
        .selectAll()
        .where("id", "=", id)
        .executeTakeFirst();
    },

    listObjectTypes(): Promise<ObjectTypeRow[]> {
      return meta
        .selectFrom("object_type")
        .selectAll()
        .orderBy("api_name")
        .execute();
    },

    getProperties(objectTypeId: string): Promise<PropertyRow[]> {
      return meta
        .selectFrom("property")
        .selectAll()
        .where("object_type_id", "=", objectTypeId)
        .orderBy("api_name")
        .execute();
    },

    getProperty(id: string): Promise<PropertyRow | undefined> {
      return meta
        .selectFrom("property")
        .selectAll()
        .where("id", "=", id)
        .executeTakeFirst();
    },

    getOutboundLinks(objectTypeId: string): Promise<LinkRow[]> {
      return meta
        .selectFrom("link")
        .selectAll()
        .where("source_type_id", "=", objectTypeId)
        .execute();
    },

    getInboundLinks(objectTypeId: string): Promise<LinkRow[]> {
      return meta
        .selectFrom("link")
        .selectAll()
        .where("target_type_id", "=", objectTypeId)
        .execute();
    },

    getActions(objectTypeId: string) {
      return meta
        .selectFrom("action_type")
        .selectAll()
        .where("object_type_id", "=", objectTypeId)
        .orderBy("api_name")
        .execute();
    },
  };
}

export type Ontology = ReturnType<typeof ontologyFor>;

export function primaryKeyProperty(props: PropertyRow[]): PropertyRow | undefined {
  return props.find((p) => p.is_primary_key === true);
}

// datasource_column → api_name 으로 인스턴스 행을 변환한다.
export function toApiShape(
  row: Record<string, unknown>,
  props: PropertyRow[],
): Record<string, unknown> {
  const byColumn = new Map<string, string>();
  for (const p of props) {
    if (p.datasource_column) byColumn.set(p.datasource_column, p.api_name);
  }
  const out: Record<string, unknown> = {};
  for (const [column, value] of Object.entries(row)) {
    out[byColumn.get(column) ?? column] = value;
  }
  return out;
}

// ---------------------------------------------------------------------------
// cardinality 해석 — `<source>_to_<target>` (예: many_to_one).
//   아웃바운드(소스→타겟): 타겟 쪽이 many 면 배열, one 이면 단일.
//   인바운드(타겟→소스): 소스 쪽이 many 면 배열, one 이면 단일.
// ---------------------------------------------------------------------------

function cardinalitySides(cardinality: string | null): {
  source: string;
  target: string;
} {
  const [source = "many", target = "one"] = (cardinality ?? "many_to_one").split(
    "_to_",
  );
  return { source, target };
}

export function outboundIsArray(cardinality: string | null): boolean {
  return cardinalitySides(cardinality).target === "many";
}

export function inboundIsArray(cardinality: string | null): boolean {
  return cardinalitySides(cardinality).source === "many";
}

// ---------------------------------------------------------------------------
// 동적 인스턴스 조회 — 식별자는 검증 + quoting, 값은 바인드 파라미터.
// ---------------------------------------------------------------------------

type FilterPair = { column: string; value: string };

export async function selectInstances(
  schema: InstanceSchema,
  table: string,
  filters: FilterPair[],
): Promise<Record<string, unknown>[]> {
  assertSafeIdentifier(schema);
  assertSafeIdentifier(table);

  const conditions = filters.map(
    (f) => sql`${sql.ref(assertSafeIdentifier(f.column))} = ${f.value}`,
  );
  const where =
    conditions.length > 0 ? sql` where ${sql.join(conditions, sql` and `)}` : sql``;

  const result = await sql<Record<string, unknown>>`select * from ${sql.id(
    schema,
    table,
  )}${where}`.execute(db);
  return result.rows;
}

// ---------------------------------------------------------------------------
// 연산자 기반 동적 필터 조회.
//   식별자(스키마·테이블·컬럼)는 assertSafeIdentifier + quoting 으로만 SQL 에
//   들어가고, 사용자 값은 전부 바인드 파라미터로 전달한다. 연산자 기호는 아래
//   화이트리스트에서만 나온다(사용자 입력을 SQL 로 흘리지 않는다).
// ---------------------------------------------------------------------------

export const FILTER_OPS = [
  "eq",
  "neq",
  "gt",
  "gte",
  "lt",
  "lte",
  "in",
  "contains",
  "isNull",
  "isNotNull",
] as const;
export type FilterOp = (typeof FILTER_OPS)[number];

export function isFilterOp(value: string): value is FilterOp {
  return (FILTER_OPS as readonly string[]).includes(value);
}

// value 를 필요로 하지 않는(피연산자가 컬럼 하나뿐인) 연산자.
const UNARY_OPS = new Set<FilterOp>(["isNull", "isNotNull"]);
export function isUnaryOp(op: FilterOp): boolean {
  return UNARY_OPS.has(op);
}

// 이항 비교 연산자 → SQL 기호(고정 화이트리스트).
const COMPARISON_SQL: Record<string, string> = {
  eq: "=",
  neq: "<>",
  gt: ">",
  gte: ">=",
  lt: "<",
  lte: "<=",
};

export interface InstanceFilter {
  column: string; // datasource_column
  op: FilterOp;
  value?: unknown;
}

export async function queryInstances(
  schema: InstanceSchema,
  table: string,
  filters: InstanceFilter[],
  limit?: number,
): Promise<Record<string, unknown>[]> {
  assertSafeIdentifier(schema);
  assertSafeIdentifier(table);

  const conditions = filters.map((f) => {
    const col = sql.ref(assertSafeIdentifier(f.column));
    switch (f.op) {
      case "isNull":
        return sql`${col} is null`;
      case "isNotNull":
        return sql`${col} is not null`;
      case "in": {
        // 값은 배열이어야 한다. 배열 전체를 하나의 바인드 파라미터로 넘긴다.
        const arr = Array.isArray(f.value) ? f.value : [f.value];
        return sql`${col} = any(${arr})`;
      }
      case "contains":
        // 부분 문자열(대소문자 무시). 값은 바인드 파라미터라 주입 위험은 없다.
        return sql`${col} ilike ${`%${String(f.value)}%`}`;
      default: {
        const op = COMPARISON_SQL[f.op];
        if (!op) throw new Error(`Unsupported filter op: ${f.op}`);
        return sql`${col} ${sql.raw(op)} ${f.value}`;
      }
    }
  });

  const where =
    conditions.length > 0 ? sql` where ${sql.join(conditions, sql` and `)}` : sql``;

  // limit 은 양의 정수만 허용하고 바인드 파라미터로 전달한다.
  const limitClause =
    limit != null && Number.isInteger(limit) && limit > 0
      ? sql` limit ${limit}`
      : sql``;

  const result = await sql<Record<string, unknown>>`select * from ${sql.id(
    schema,
    table,
  )}${where}${limitClause}`.execute(db);
  return result.rows;
}

export async function countInstances(
  schema: InstanceSchema,
  table: string,
): Promise<number> {
  assertSafeIdentifier(schema);
  assertSafeIdentifier(table);

  const result = await sql<{ count: number }>`select count(*)::int as count from ${sql.id(
    schema,
    table,
  )}`.execute(db);
  return Number(result.rows[0]?.count ?? 0);
}

export async function selectInstancesByColumn(
  schema: InstanceSchema,
  table: string,
  column: string,
  value: unknown,
): Promise<Record<string, unknown>[]> {
  assertSafeIdentifier(schema);
  assertSafeIdentifier(table);
  assertSafeIdentifier(column);

  const result = await sql<Record<string, unknown>>`select * from ${sql.id(
    schema,
    table,
  )} where ${sql.ref(column)} = ${value}`.execute(db);
  return result.rows;
}

// ---------------------------------------------------------------------------
// 양방향 1-hop 링크 해석.
// ---------------------------------------------------------------------------

export interface ResolvedLink {
  name: string | null;
  direction: "outbound" | "inbound";
  cardinality: string | null;
  objectType: string; // 상대편 오브젝트 타입 api_name
  target?: Record<string, unknown> | null;
  items?: Record<string, unknown>[];
}

export async function resolveLinks(
  o: Ontology,
  objectType: ObjectTypeRow,
  props: PropertyRow[],
  row: Record<string, unknown>,
): Promise<Record<string, ResolvedLink>> {
  const links: Record<string, ResolvedLink> = {};

  // --- 아웃바운드: source_type_id 가 이 타입. via FK 값을 읽어 타겟을 조회. ---
  for (const link of await o.getOutboundLinks(objectType.id)) {
    if (!link.via_property_id) continue;
    const viaProp = await o.getProperty(link.via_property_id);
    const targetType = await o.getObjectTypeById(link.target_type_id);
    if (!viaProp?.datasource_column || !targetType?.datasource_table) continue;

    const targetProps = await o.getProperties(targetType.id);
    const targetPk = primaryKeyProperty(targetProps);
    const isArray = outboundIsArray(link.cardinality);
    const fkValue = row[viaProp.datasource_column];

    let rows: Record<string, unknown>[] = [];
    if (fkValue != null && targetPk?.datasource_column) {
      const found = await selectInstancesByColumn(
        o.schema,
        targetType.datasource_table,
        targetPk.datasource_column,
        fkValue,
      );
      rows = found.map((r) => toApiShape(r, targetProps));
    }

    // 아웃바운드 라벨은 api_name / name.
    links[link.api_name] = {
      name: link.name,
      direction: "outbound",
      cardinality: link.cardinality,
      objectType: targetType.api_name,
      ...(isArray ? { items: rows } : { target: rows[0] ?? null }),
    };
  }

  // --- 인바운드: target_type_id 가 이 타입. 이쪽 PK 를 가리키는 소스들을 조회. ---
  const pk = primaryKeyProperty(props);
  const pkValue = pk?.datasource_column ? row[pk.datasource_column] : undefined;

  for (const link of await o.getInboundLinks(objectType.id)) {
    if (!link.via_property_id) continue;
    const viaProp = await o.getProperty(link.via_property_id); // 소스 테이블의 FK 컬럼
    const sourceType = await o.getObjectTypeById(link.source_type_id);
    if (!viaProp?.datasource_column || !sourceType?.datasource_table) continue;

    const sourceProps = await o.getProperties(sourceType.id);
    const isArray = inboundIsArray(link.cardinality);

    let rows: Record<string, unknown>[] = [];
    if (pkValue != null) {
      const found = await selectInstancesByColumn(
        o.schema,
        sourceType.datasource_table,
        viaProp.datasource_column,
        pkValue,
      );
      rows = found.map((r) => toApiShape(r, sourceProps));
    }

    // 인바운드 라벨은 inverse_api_name / inverse_name.
    const key = link.inverse_api_name ?? `${link.api_name}_inbound`;
    links[key] = {
      name: link.inverse_name,
      direction: "inbound",
      cardinality: link.cardinality,
      objectType: sourceType.api_name,
      ...(isArray ? { items: rows } : { target: rows[0] ?? null }),
    };
  }

  return links;
}
