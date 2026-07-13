// 제조(양조) 운영 분석 에이전트.
//
// query_objects / get_object 툴로 온톨로지를 조회해 생산 현황을 분석한다.
// 툴 등록, 온톨로지 스키마 + COURSE_NOW 주입, 이벤트 스트리밍 UI, Langfuse
// 트레이싱, identity 헤더는 모두 runAgent 가 처리하므로 여기서는 identity /
// 시스템 프롬프트 / 사용자 질문만 넘긴다.
//
// 사용법:
//   node --env-file=.env apps/agents/src/agents/manufacturing/index.ts "<질문>"
import { runAgent } from "../../run-agent.ts";
import { queryObjectsTool } from "../../tools/shared/queryObjects.ts";
import { getObjectTool } from "../../tools/shared/getObject.ts";

const SYSTEM_PROMPT =
  "You are a brewery operations analyst. You help operators understand the " +
  "current state of production by querying the ontology. Always cite specific " +
  "object IDs when answering. Don't speculate about data you haven't queried. " +
  "If you can't answer with the available tools, say so.";

// 사용자 질문은 process.argv 에서 받는다(스크립트 인자 전체를 하나의 질문으로).
const question = process.argv.slice(2).join(" ").trim();

if (!question) {
  console.error(
    'Usage: node --env-file=.env apps/agents/src/agents/manufacturing/index.ts "<question>"',
  );
  process.exit(1);
}

await runAgent({
  identity: "analytics-agent",
  prompt: question,
  tools: [queryObjectsTool, getObjectTool],
  options: { systemPrompt: SYSTEM_PROMPT },
});
