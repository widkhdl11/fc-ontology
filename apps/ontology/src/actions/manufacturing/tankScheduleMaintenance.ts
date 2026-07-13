import type { Selectable } from "kysely";
import type { MaintenanceLogTable, TankTable } from "../../db.ts";
import { ActionError, type ActionHandler } from "../types.ts";

type Tank = Selectable<TankTable>;
type MaintenanceLog = Selectable<MaintenanceLogTable>;

interface ScheduleMaintenanceParams {
  // 형태(enum, date-time, 존재 여부)는 라우트가 parameter_schema 로 이미 검증했다.
  type: "inspection" | "preventive" | "corrective" | "cleaning";
  plannedAt: string;
  notes: string;
}

interface ScheduleMaintenanceResult {
  tank: Tank;
  maintenanceLog: MaintenanceLog;
}

// Tank.scheduleMaintenance — 탱크를 정비를 위해 오프라인으로 돌리고(status →
// 'maintenance'), plannedAt/notes 를 담은 'scheduled' 정비 로그를 만든다.
// 발효(fermenting) 중인 배치가 배정돼 있으면 오프라인 전환을 거부한다.
export const tankScheduleMaintenance: ActionHandler<
  Tank,
  ScheduleMaintenanceParams,
  ScheduleMaintenanceResult
> = async ({ instance: tank, params, ctx }) => {
  // 1) 비즈니스 검증: plannedAt 이 유효한 날짜여야 한다.
  //    (cfworker/json-schema 는 기본적으로 format:date-time 을 강제하지 않으므로
  //     값 파싱은 여기서 확인한다.)
  const plannedAt = new Date(params.plannedAt);
  if (Number.isNaN(plannedAt.getTime())) {
    throw new ActionError(
      `plannedAt is not a valid datetime: ${params.plannedAt}`,
    );
  }

  // 정비 로그 id — 도메인 의미를 담은 TEXT PK. 시드 규칙과 동일한
  // `ML-<탱크(하이픈 제거)>-<YYYY-MM-DD>` 형태. (예: 'ML-T12-2026-05-10')
  const tankPart = tank.id.replace(/-/g, "");
  const datePart = plannedAt.toISOString().slice(0, 10);
  const logId = `ML-${tankPart}-${datePart}`;

  // 2) 한 트랜잭션에서: fermenting 배치 검증 → tank 오프라인 → 정비 로그 생성 →
  //    audit_log 이중 스냅샷.
  return ctx.db.transaction().execute(async (trx) => {
    // 발효 중인 배치가 이 탱크에 배정돼 있으면 오프라인 전환 불가.
    const fermenting = await trx
      .selectFrom("manufacturing.batch")
      .select("id")
      .where("assigned_tank_id", "=", tank.id)
      .where("status", "=", "fermenting")
      .execute();
    if (fermenting.length > 0) {
      throw new ActionError(
        `Tank ${tank.id} cannot go offline — it has fermenting batch(es): ${fermenting
          .map((b) => b.id)
          .join(", ")}.`,
      );
    }

    // 탱크 오프라인.
    const updatedTank = await trx
      .updateTable("manufacturing.tank")
      .set({ status: "maintenance" })
      .where("id", "=", tank.id)
      .returningAll()
      .executeTakeFirstOrThrow();

    // 정비 로그 생성 ('scheduled', plannedAt/notes 기록).
    const maintenanceLog = await trx
      .insertInto("manufacturing.maintenance_log")
      .values({
        id: logId,
        target_type: "tank",
        target_id: tank.id,
        type: params.type,
        status: "scheduled",
        planned_at: plannedAt,
        started_at: null,
        completed_at: null,
        notes: params.notes,
      })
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
        target_id: tank.id,
        actor: ctx.actor,
        params,
        result: maintenanceLog,
      })
      .execute();

    return { tank: updatedTank, maintenanceLog };
  });
};
