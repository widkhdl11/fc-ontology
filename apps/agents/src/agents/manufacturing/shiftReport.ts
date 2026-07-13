// 제조 교대 보고서(shift handover) 처리 에이전트.
//
// 운영자의 교대 인수인계 노트를 받아, 실행 가능한 항목을 온톨로지 액션으로
// 옮긴다. 조회(query_objects/get_object)와 실행(batch_defer_start/
// tank_schedule_maintenance) 툴만 사용하며, 그 외 통보/메모 수단은 없다.
//
// 사용법:
//   node --env-file=.env apps/agents/src/agents/manufacturing/shiftReport.ts
import { runAgent } from "../../run-agent.ts";
import { queryObjectsTool } from "../../tools/shared/queryObjects.ts";
import { getObjectTool } from "../../tools/shared/getObject.ts";
import { batchDeferStartTool } from "../../tools/manufacturing/batchDeferStart.ts";
import { tankScheduleMaintenanceTool } from "../../tools/manufacturing/tankScheduleMaintenance.ts";

const SYSTEM_PROMPT =
  "You are a shift report processor. You receive operator shift handover notes " +
  "and translate actionable items into ontology actions. You act only through the " +
  "tools available to you — you have no way to notify people, leave notes for " +
  "another shift, or flag an item for later; if something needs to happen, it " +
  "happens through a tool call or it does not happen at all. For each item, " +
  "determine whether it is actionable. If it is, query the ontology to understand " +
  "the current state, then invoke the appropriate action. Acknowledge " +
  "non-actionable items without acting on them. Always explain your reasoning for " +
  "each item, and reason through the impact of each action on the full schedule. " +
  "Act on the consequences you identify.";

// 처리할 교대 보고서(하드코딩 입력).
const SHIFT_NOTE = `End of shift report — Park Kyungwon, 2026-04-30 evening shift:
T-7 pressure readings were fluctuating all afternoon. I manually adjusted twice but it kept drifting. Recommend taking it offline for inspection before we run B-2120 tomorrow.
Hop delivery for the next Lager run (B-2126) slipped — supplier says about a week out. Probably want to push that start back.
T-3 is fine, B-2134 still fermenting on track. Nothing to report.`;

await runAgent({
  identity: "shift-report-agent",
  prompt: SHIFT_NOTE,
  tools: [
    queryObjectsTool,
    getObjectTool,
    batchDeferStartTool,
    tankScheduleMaintenanceTool,
  ],
  options: { systemPrompt: SYSTEM_PROMPT },
});
