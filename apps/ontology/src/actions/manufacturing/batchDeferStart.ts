import type { Selectable } from "kysely";
import type { BatchTable } from "../../db.ts";
import { ActionError, type ActionHandler } from "../types.ts";

type Batch = Selectable<BatchTable>;

interface DeferStartParams {
  // 형태(문자열, 존재 여부)는 라우트가 parameter_schema 로 이미 검증했다.
  newPlannedStart: string;
}

// Batch.deferStart — 배치의 계획 시작 시점을 미룬다.
export const batchDeferStart: ActionHandler<Batch, DeferStartParams, Batch> = async ({
  instance,
  params,
  ctx,
}) => {
  // 1) 비즈니스 검증: 상태가 'queued' 이고, 새 시작 시점이 미래여야 한다.
  if (instance.status !== "queued") {
    throw new ActionError(
      `Batch ${instance.id} must be 'queued' to defer its start, but is '${
        instance.status ?? "null"
      }'.`,
    );
  }

  const newStart = new Date(params.newPlannedStart);
  if (Number.isNaN(newStart.getTime())) {
    throw new ActionError(
      `newPlannedStart is not a valid datetime: ${params.newPlannedStart}`,
    );
  }
  if (newStart.getTime() <= Date.now()) {
    throw new ActionError(
      `newPlannedStart must be in the future: ${params.newPlannedStart}`,
    );
  }

  // 2) 한 트랜잭션에서: batch.planned_start 갱신 + audit_log 이중 스냅샷 기록.
  return ctx.db.transaction().execute(async (trx) => {
    const updated = await trx
      .updateTable("manufacturing.batch")
      .set({ planned_start: newStart })
      .where("id", "=", instance.id)
      .returningAll()
      .executeTakeFirstOrThrow();

    // 이중 스냅샷: UUID FK 와 실행 당시 api_name 을 함께 저장한다.
    await trx
      .withSchema(ctx.schema)
      .insertInto("audit_log")
      .values({
        action_type_id: ctx.action.id,
        action_api_name: ctx.action.api_name,
        target_type_id: ctx.objectType.id,
        target_type_api_name: ctx.objectType.api_name,
        target_id: instance.id,
        actor: ctx.actor,
        params,
        result: updated,
      })
      .execute();

    // 3) 갱신된 배치 반환.
    return updated;
  });
};
