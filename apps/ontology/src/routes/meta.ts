import { Hono } from "hono";
import { db } from "../db.ts";
import {
  DEFAULT_INSTANCE_SCHEMA,
  countInstances,
  isInstanceSchema,
  ontologyFor,
} from "../ontology.ts";

// 메타데이터 라우트. 조회는 항상 api_name 으로 한다(표시용 name 사용 금지).
export const metaRoutes = new Hono();

// GET /meta/types — 모든 오브젝트 타입 + 인스턴스 개수.
metaRoutes.get("/meta/types", async (c) => {
  const schema = DEFAULT_INSTANCE_SCHEMA;
  if (!isInstanceSchema(schema)) {
    return c.json({ error: `Unknown instance schema: ${schema}` }, 400);
  }

  const types = await ontologyFor(schema).listObjectTypes();
  const withCounts = await Promise.all(
    types.map(async (t) => ({
      ...t,
      instanceCount: t.datasource_table
        ? await countInstances(schema, t.datasource_table).catch(() => null)
        : null,
    })),
  );

  return c.json({ count: withCounts.length, types: withCounts });
});

// GET /meta/types/:type — 한 타입의 메타데이터 번들 + 인스턴스 개수.
metaRoutes.get("/meta/types/:type", async (c) => {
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

  const [properties, outbound, inbound, actions] = await Promise.all([
    o.getProperties(objectType.id),
    o.getOutboundLinks(objectType.id),
    o.getInboundLinks(objectType.id),
    o.getActions(objectType.id),
  ]);

  const instanceCount = objectType.datasource_table
    ? await countInstances(schema, objectType.datasource_table).catch(() => null)
    : null;

  return c.json({
    objectType: { ...objectType, instanceCount },
    properties,
    links: { outbound, inbound },
    actions,
  });
});

// PATCH /meta/types/:type — object_type 행의 표시명(name)/description 수정.
metaRoutes.patch("/meta/types/:type", async (c) => {
  const type = c.req.param("type");
  const schema = DEFAULT_INSTANCE_SCHEMA;
  if (!isInstanceSchema(schema)) {
    return c.json({ error: `Unknown instance schema: ${schema}` }, 400);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Request body is not valid JSON" }, 400);
  }
  if (typeof body !== "object" || body === null) {
    return c.json({ error: "Request body must be a JSON object" }, 400);
  }

  const { name, description } = body as {
    name?: unknown;
    description?: unknown;
  };

  const patch: { name?: string; description?: string | null } = {};

  if (name !== undefined) {
    if (typeof name !== "string" || name.trim().length === 0) {
      return c.json({ error: "name must be a non-empty string" }, 400);
    }
    patch.name = name.trim();
  }
  if (description !== undefined) {
    if (description !== null && typeof description !== "string") {
      return c.json({ error: "description must be a string or null" }, 400);
    }
    patch.description = description;
  }

  if (Object.keys(patch).length === 0) {
    return c.json({ error: "Nothing to update (provide name and/or description)" }, 400);
  }

  const updated = await db
    .withSchema(schema)
    .updateTable("object_type")
    .set(patch)
    .where("api_name", "=", type)
    .returningAll()
    .executeTakeFirst();

  if (!updated) {
    return c.json({ error: `Unknown object type: ${type}` }, 404);
  }

  return c.json(updated);
});
