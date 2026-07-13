import { tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { invokeAction } from "./invokeAction.ts";

// tank_schedule_maintenance — Tank.scheduleMaintenance 액션을 호출한다.
// 파라미터는 action_type.parameter_schema 와 동기 상태로 유지한다:
//   { type: enum, plannedAt: string(date-time), notes: string }
export const tankScheduleMaintenanceTool = tool(
  "tank_schedule_maintenance",
  "Schedule maintenance on a tank by invoking the Tank.scheduleMaintenance action. " +
    "This takes the tank offline (sets its status to 'maintenance') and creates a " +
    "'scheduled' maintenance log. Fails if the tank has a batch in 'fermenting' status.",
  {
    tankId: z.string().describe("The tank's instance id, e.g. 'T-8'."),
    type: z
      .enum(["inspection", "preventive", "corrective", "cleaning"])
      .describe("The kind of maintenance to schedule."),
    plannedAt: z
      .string()
      .describe(
        "Planned maintenance time as an ISO 8601 datetime, e.g. '2026-05-10T08:00:00Z'.",
      ),
    notes: z
      .string()
      .describe("A short note describing the planned maintenance."),
  },
  async (args) =>
    invokeAction("tank", args.tankId, "scheduleMaintenance", {
      type: args.type,
      plannedAt: args.plannedAt,
      notes: args.notes,
    }),
);
