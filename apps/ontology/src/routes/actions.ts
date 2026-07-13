import { Validator } from "@cfworker/json-schema";
import { Hono } from "hono";
import { actionHandlers } from "../actions/registry.ts";
import { ActionError, type ActionContext } from "../actions/types.ts";
import { db } from "../db.ts";
import {
  DEFAULT_INSTANCE_SCHEMA,
  assertSafeIdentifier,
  isInstanceSchema,
  ontologyFor,
  primaryKeyProperty,
  selectInstancesByColumn,
} from "../ontology.ts";

// 액션 호출 라우트.
export const actionRoutes = new Hono();

// POST /:type/:id/actions/:actionName
// action_type 에서 액션을 찾고, body 를 parameter_schema 로 검증한 뒤,
// `${objectTypeApiName}.${actionApiName}` 키의 핸들러로 디스패치한다.
actionRoutes.post("/:type/:id/actions/:actionName", async (c) => {
  const type = c.req.param("type");
  const id = c.req.param("id");
  const actionName = c.req.param("actionName");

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

  // 액션 조회. api_name 은 오브젝트 타입 안에서만 유일하므로 object_type_id 로
  // 스코프해 원본 actionName 그대로 찾는다 (예: type='batch', action='deferStart').
  const action = await db
    .withSchema(schema)
    .selectFrom("action_type")
    .selectAll()
    .where("object_type_id", "=", objectType.id)
    .where("api_name", "=", actionName)
    .executeTakeFirst();
  if (!action) {
    return c.json({ error: `Unknown action '${actionName}' for type ${type}` }, 404);
  }

  // 대상 인스턴스 로드.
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
  const instance = rows[0];
  if (!instance) {
    return c.json({ error: `${type} not found: ${id}` }, 404);
  }

  // body 파싱(비어 있으면 {}).
  let body: unknown = {};
  const rawBody = await c.req.text();
  if (rawBody.trim().length > 0) {
    try {
      body = JSON.parse(rawBody);
    } catch {
      return c.json({ error: "Request body is not valid JSON" }, 400);
    }
  }

  // parameter_schema 로 body 형태 검증 (cfworker/json-schema).
  if (action.parameter_schema && typeof action.parameter_schema === "object") {
    const validator = new Validator(action.parameter_schema as object);
    const result = validator.validate(body);
    if (!result.valid) {
      return c.json(
        { error: "Parameter validation failed", details: result.errors },
        400,
      );
    }
  }

  // 핸들러 디스패치. 키는 `${objectTypeApiName}.${actionApiName}` (예: 'batch.deferStart').
  const handlerKey = `${objectType.api_name}.${action.api_name}`;
  const handler = actionHandlers[handlerKey];
  if (!handler) {
    return c.json(
      { error: `No handler registered for action ${handlerKey}` },
      501,
    );
  }

  const ctx: ActionContext = {
    db,
    schema,
    objectType,
    action,
    actor: c.req.header("x-actor") ?? "system",
  };

  try {
    const result = await handler({
      instance,
      params: body as Record<string, unknown>,
      ctx,
    });
    return c.json({ ok: true, action: action.api_name, result });
  } catch (err) {
    // 비즈니스 규칙 위반은 422, 그 외는 500.
    if (err instanceof ActionError) {
      return c.json({ error: err.message }, 422);
    }
    console.error(`Action ${action.api_name} failed:`, err);
    return c.json(
      { error: "Action execution failed", message: (err as Error).message },
      500,
    );
  }
});
