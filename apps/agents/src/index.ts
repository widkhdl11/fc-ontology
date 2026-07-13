// 예시 에이전트 진입점. 공용 runAgent 를 import 하는 것만으로 OTel/Langfuse
// 계측, 온톨로지 MCP 툴 등록, 스키마·COURSE_NOW 주입, 이벤트 스트리밍 UI(포트
// 3001), identity 헤더가 모두 준비된다. 각 에이전트는 자기가 쓸 tools 를 넘긴다.
import { runAgent } from "./run-agent.ts";
import { queryObjectsTool } from "./tools/shared/queryObjects.ts";
import { getObjectTool } from "./tools/shared/getObject.ts";

await runAgent({
  identity: "demo-agent",
  prompt:
    "Which batches are currently fermenting, and are any of them concerning? " +
    "Use the ontology tools to check.",
  tools: [queryObjectsTool, getObjectTool],
});
