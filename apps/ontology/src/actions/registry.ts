import { batchDeferStart } from "./manufacturing/batchDeferStart.ts";
import { tankScheduleMaintenance } from "./manufacturing/tankScheduleMaintenance.ts";
import type { AnyActionHandler } from "./types.ts";

// 핸들러 맵. key 는 `${objectTypeApiName}.${actionApiName}` 형태 (예: 'batch.deferStart').
export const actionHandlers: Record<string, AnyActionHandler> = {
  "batch.deferStart": batchDeferStart,
  "tank.scheduleMaintenance": tankScheduleMaintenance,
};
