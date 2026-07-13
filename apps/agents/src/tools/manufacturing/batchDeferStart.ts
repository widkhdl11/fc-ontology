import { tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { invokeAction } from "./invokeAction.ts";

// batch_defer_start — Batch.deferStart 액션을 호출한다.
// 파라미터는 action_type.parameter_schema 와 동기 상태로 유지한다:
//   { newPlannedStart: string(date-time) }
export const batchDeferStartTool = tool(
  "batch_defer_start",
  "Defer a batch's planned start date by invoking the Batch.deferStart action. " +
    "The batch must be in 'queued' status and the new start must be in the future.",
  {
    batchId: z
      .string()
      .describe("The batch's instance id, e.g. 'B-2105'."),
    newPlannedStart: z
      .string()
      .describe(
        "New planned start as an ISO 8601 datetime, e.g. '2026-05-10T08:00:00Z'. Must be in the future.",
      ),
  },
  async (args) =>
    invokeAction("batch", args.batchId, "deferStart", {
      newPlannedStart: args.newPlannedStart,
    }),
);
