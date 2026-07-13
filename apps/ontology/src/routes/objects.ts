import { Hono } from "hono";
import { db } from "../db.ts";
import {
  DEFAULT_INSTANCE_SCHEMA,
  type InstanceFilter,
  assertSafeIdentifier,
  isFilterOp,
  isInstanceSchema,
  isUnaryOp,
  ontologyFor,
  primaryKeyProperty,
  queryInstances,
  resolveLinks,
  selectInstances,
  selectInstancesByColumn,
  toApiShape,
} from "../ontology.ts";

// 인스턴스 라우트. 스키마는 화이트리스트 상의 인스턴스 스키마만 허용한다.
// (지금은 요청 경로에 스키마가 없으므로 기본 스키마를 쓰되, 사용 전에 검증한다.)
export const objectRoutes = new Hono();

// GET /:type — 타입의 인스턴스 목록. 선택적 쿼리 파라미터 필터.
objectRoutes.get("/:type", async (c) => {
  const type = c.req.param("type");
  const schema = DEFAULT_INSTANCE_SCHEMA;
  if (!isInstanceSchema(schema)) {
    return c.json({ error: `Unknown instance schema: ${schema}` }, 400);
  }

  const o = ontologyFor(schema);
  const objectType = await o.getObjectTypeByApiName(type);
  if (!objectType) {
    return c.json({ error: `Unknown object type: ${type}` }, 404);
  }
  if (!objectType.datasource_table) {
    return c.json({ error: `Object type ${type} has no datasource_table` }, 500);
  }

  const props = await o.getProperties(objectType.id);
  const propByApiName = new Map(props.map((p) => [p.api_name, p]));

  // 쿼리 파라미터를 필터로. 키는 property api_name 이어야 한다.
  const filters: { column: string; value: string }[] = [];
  for (const [key, value] of Object.entries(c.req.query())) {
    const prop = propByApiName.get(key);
    if (!prop || !prop.datasource_column) {
      return c.json({ error: `Unknown filter property: ${key}` }, 400);
    }
    filters.push({ column: prop.datasource_column, value });
  }

  const rows = await selectInstances(
    schema,
    assertSafeIdentifier(objectType.datasource_table),
    filters,
  );
  const items = rows.map((r) => toApiShape(r, props));
  return c.json({ type, count: items.length, items });
});

// POST /:type/query — 연산자 기반 필터로 인스턴스를 조회한다.
// body: { filters?: [{ property, op, value }], limit?: number }
//   - property 는 property api_name, op 는 eq/neq/gt/gte/lt/lte/in/contains/
//     isNull/isNotNull, value 는 op 에 맞는 값(단항 연산자는 생략).
objectRoutes.post("/:type/query", async (c) => {
  const type = c.req.param("type");
  const schema = DEFAULT_INSTANCE_SCHEMA;
  if (!isInstanceSchema(schema)) {
    return c.json({ error: `Unknown instance schema: ${schema}` }, 400);
  }

  const o = ontologyFor(schema);
  const objectType = await o.getObjectTypeByApiName(type);
  if (!objectType) {
    return c.json({ error: `Unknown object type: ${type}` }, 404);
  }
  if (!objectType.datasource_table) {
    return c.json({ error: `Object type ${type} has no datasource_table` }, 500);
  }

  // body 파싱(비어 있으면 {}).
  let body: { filters?: unknown; limit?: unknown } = {};
  const rawBody = await c.req.text();
  if (rawBody.trim().length > 0) {
    try {
      body = JSON.parse(rawBody);
    } catch {
      return c.json({ error: "Request body is not valid JSON" }, 400);
    }
  }

  // limit 검증(선택). 양의 정수만 허용.
  let limit: number | undefined;
  if (body.limit != null) {
    if (typeof body.limit !== "number" || !Number.isInteger(body.limit) || body.limit <= 0) {
      return c.json({ error: "limit must be a positive integer" }, 400);
    }
    limit = body.limit;
  }

  // filters 검증(선택). property → datasource_column 매핑, op 화이트리스트.
  const props = await o.getProperties(objectType.id);
  const propByApiName = new Map(props.map((p) => [p.api_name, p]));

  const filters: InstanceFilter[] = [];
  if (body.filters != null) {
    if (!Array.isArray(body.filters)) {
      return c.json({ error: "filters must be an array" }, 400);
    }
    for (const raw of body.filters) {
      if (typeof raw !== "object" || raw === null) {
        return c.json({ error: "Each filter must be an object" }, 400);
      }
      const { property, op, value } = raw as {
        property?: unknown;
        op?: unknown;
        value?: unknown;
      };
      if (typeof property !== "string") {
        return c.json({ error: "filter.property must be a string" }, 400);
      }
      if (typeof op !== "string" || !isFilterOp(op)) {
        return c.json({ error: `Unknown filter op: ${String(op)}` }, 400);
      }
      const prop = propByApiName.get(property);
      if (!prop || !prop.datasource_column) {
        return c.json({ error: `Unknown filter property: ${property}` }, 400);
      }
      if (!isUnaryOp(op) && value === undefined) {
        return c.json({ error: `filter op '${op}' requires a value` }, 400);
      }
      filters.push({ column: prop.datasource_column, op, value });
    }
  }

  const rows = await queryInstances(
    schema,
    assertSafeIdentifier(objectType.datasource_table),
    filters,
    limit,
  );
  const items = rows.map((r) => toApiShape(r, props));
  return c.json({ type, count: items.length, items });
});

// GET /:type/:id — 인스턴스 1건 + 양방향 1-hop 링크 해석.
objectRoutes.get("/:type/:id", async (c) => {
  const type = c.req.param("type");
  const id = c.req.param("id");
  const schema = DEFAULT_INSTANCE_SCHEMA;
  if (!isInstanceSchema(schema)) {
    return c.json({ error: `Unknown instance schema: ${schema}` }, 400);
  }

  const o = ontologyFor(schema);
  const objectType = await o.getObjectTypeByApiName(type);
  if (!objectType) {
    return c.json({ error: `Unknown object type: ${type}` }, 404);
  }
  if (!objectType.datasource_table) {
    return c.json({ error: `Object type ${type} has no datasource_table` }, 500);
  }

  const props = await o.getProperties(objectType.id);
  const pk = primaryKeyProperty(props);
  if (!pk?.datasource_column) {
    return c.json({ error: `Object type ${type} has no primary key` }, 500);
  }

  const rows = await selectInstancesByColumn(
    schema,
    assertSafeIdentifier(objectType.datasource_table),
    pk.datasource_column,
    id,
  );
  const row = rows[0];
  if (!row) {
    return c.json({ error: `${type} not found: ${id}` }, 404);
  }

  const links = await resolveLinks(o, objectType, props, row);
  return c.json({
    type,
    id,
    properties: toApiShape(row, props),
    links,
  });
});

// GET /:type/:id/audit — 해당 오브젝트의 audit_log 기록(최신순).
objectRoutes.get("/:type/:id/audit", async (c) => {
  const type = c.req.param("type");
  const id = c.req.param("id");
  const schema = DEFAULT_INSTANCE_SCHEMA;
  if (!isInstanceSchema(schema)) {
    return c.json({ error: `Unknown instance schema: ${schema}` }, 400);
  }

  const objectType = await ontologyFor(schema).getObjectTypeByApiName(type);
  if (!objectType) {
    return c.json({ error: `Unknown object type: ${type}` }, 404);
  }

  const rows = await db
    .withSchema(schema)
    .selectFrom("audit_log")
    .select(["action_api_name", "actor", "params", "result", "created_at"])
    .where("target_type_id", "=", objectType.id)
    .where("target_id", "=", id)
    .orderBy("created_at", "desc")
    .execute();

  return c.json({
    type,
    id,
    count: rows.length,
    entries: rows.map((r) => ({
      action: r.action_api_name,
      actor: r.actor,
      params: r.params,
      result: r.result,
      createdAt: r.created_at,
    })),
  });
});
