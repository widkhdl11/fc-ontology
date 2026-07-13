import { batchDeferStartTool } from "./tools/manufacturing/batchDeferStart.ts";
import { tankScheduleMaintenanceTool } from "./tools/manufacturing/tankScheduleMaintenance.ts";

function show(label: string, r: { isError?: boolean; content: { text: string }[] }) {
  console.log(`\n### ${label}  isError=${r.isError ?? false}`);
  console.log(r.content[0]?.text);
}

// 1) tank_schedule_maintenance — 성공 경로 (T-7 idle)
show(
  "tank_schedule_maintenance T-7",
  await tankScheduleMaintenanceTool.handler(
    { tankId: "T-7", type: "inspection", plannedAt: "2026-05-02T09:00:00Z", notes: "wrapper smoke test" },
    undefined,
  ),
);

// 2) tank_schedule_maintenance — 실패 경로 (T-12 has fermenting batch → 422)
show(
  "tank_schedule_maintenance T-12 (expect 422)",
  await tankScheduleMaintenanceTool.handler(
    { tankId: "T-12", type: "cleaning", plannedAt: "2026-05-02T09:00:00Z", notes: "should fail" },
    undefined,
  ),
);

// 3) batch_defer_start — 성공 경로 (B-2120 queued → 미래로 연기)
show(
  "batch_defer_start B-2120",
  await batchDeferStartTool.handler(
    { batchId: "B-2120", newPlannedStart: "2026-05-15T00:00:00Z" },
    undefined,
  ),
);
