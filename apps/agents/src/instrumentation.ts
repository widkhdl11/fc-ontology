// Langfuse 트레이싱 부트스트랩.
//
// Claude Agent SDK 를 "사용하기 전에" 계측이 먼저 설정되어야 하므로, 이 모듈은
// 에이전트 스크립트의 가장 첫 import 여야 한다(clock.ts 패턴과 동일). node 의
// --env-file 이 LANGFUSE_* 환경변수를 프로세스 시작 시점에 이미 주입하므로,
// LangfuseSpanProcessor 는 올바른 자격 증명으로 초기화된다.
//
// OpenInference 의 ClaudeAgentSDKInstrumentation 이 SDK 호출을 자동으로 OTel
// 스팬으로 만들고(모델명·토큰·툴 호출 포함), LangfuseSpanProcessor 가 그 스팬을
// Langfuse 로 내보낸다.
import { ClaudeAgentSDKInstrumentation } from "@arizeai/openinference-instrumentation-claude-agent-sdk";
import { LangfuseSpanProcessor, isDefaultExportSpan } from "@langfuse/otel";
import { NodeSDK } from "@opentelemetry/sdk-node";
import * as ClaudeAgentSDKModule from "@anthropic-ai/claude-agent-sdk";

// ESM 네임스페이스 객체는 동결(frozen)되어 패치할 수 없으므로, 얕은 복사본을
// 만들어 그 복사본을 계측한다. 에이전트 코드는 반드시 이 복사본에서 query 를
// 꺼내 써야 트레이싱이 걸린다.
const ClaudeAgentSDK = { ...ClaudeAgentSDKModule };

const instrumentation = new ClaudeAgentSDKInstrumentation();
instrumentation.manuallyInstrument(ClaudeAgentSDK);

const langfuseSpanProcessor = new LangfuseSpanProcessor({
  // Langfuse 기본 스팬과 Claude Agent SDK 계측 스팬만 내보낸다.
  shouldExportSpan: ({ otelSpan }) =>
    isDefaultExportSpan(otelSpan) ||
    otelSpan.instrumentationScope.name ===
      "@arizeai/openinference-instrumentation-claude-agent-sdk",
});

const sdk = new NodeSDK({
  spanProcessors: [langfuseSpanProcessor],
  instrumentations: [instrumentation],
});

sdk.start();

// 계측된 SDK 복사본과, 종료 시 남은 트레이스를 flush 하기 위한 핸들을 노출한다.
export { ClaudeAgentSDK, sdk };
