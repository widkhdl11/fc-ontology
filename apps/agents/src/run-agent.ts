// runAgent — 에이전트 파일들이 진입점으로 import 하는 공용 래퍼.
//
// SDK 의 query() 를 감싸며 네 가지를 책임진다:
//   1. 포트 3001(AGENT_UI_PORT 로 override 가능)에 HTTP 서버를 띄워, 자체 완결형
//      HTML 페이지를 제공하고 툴 호출/결과/어시스턴트 텍스트/최종 결과를 SSE 로
//      예쁘게 스트리밍한다.
//   2. OpenTelemetry(@langfuse/otel + sdk-node + openinference)를 초기화해 모든
//      query() 호출이 LANGFUSE_* 환경변수만 있으면 자동으로 Langfuse 로 트레이싱
//      되게 한다. (초기화·SDK 패치는 ./instrumentation.ts 가 담당 — query 를
//      "쓰기 전에" 로드되도록 이 파일의 첫 import 로 둔다.)
//   3. COURSE_NOW 오버라이드 날짜 안내 + 온톨로지 스키마(buildSchemaBlock)를
//      query() 호출 전에 시스템 프롬프트로 자동 주입한다.
//
// 또한 identity 문자열을 받아 (a) Langfuse 트레이스 이름으로 쓰고, (b) 시작 시점에
// fetch 인터셉터를 설치해 ONTOLOGY_URL 로 나가는 요청에만 x-caller-identity 헤더를
// 붙인다(Anthropic·Langfuse 등 다른 호출에는 붙이지 않는다).
//
// 권한: 우리 MCP 서버(ontology)의 툴만 허용(질문 없이 사용)하고, Bash/Read 는
// 명시적으로 금지하며, 그 외 모든 툴/서버는 즉시 거부한다.
//
// 에이전트가 끝나면 남은 트레이스를 flush 하고 프로세스를 종료한다.

import { ClaudeAgentSDK, sdk } from "./instrumentation.ts";
import { createServer, type ServerResponse } from "node:http";
import { trace } from "@opentelemetry/api";
import type {
  CanUseTool,
  Options,
  SdkMcpToolDefinition,
  SDKMessage,
} from "@anthropic-ai/claude-agent-sdk";
import { ONTOLOGY_URL } from "./config.ts";
import { buildSchemaBlock } from "./helpers/buildSchemaBlock.ts";

const { query, createSdkMcpServer } = ClaudeAgentSDK;

// 우리 MCP 서버 이름. 툴은 `mcp__ontology__<tool.name>` 으로 모델에 노출된다.
const MCP_SERVER_NAME = "ontology";

export interface RunAgentParams {
  identity: string;
  prompt: string;
  // 이 에이전트가 쓸 툴. runAgent 가 이걸로 MCP 서버와 allowedTools 를 구성한다.
  tools: SdkMcpToolDefinition<any>[];
  options?: Options;
}

// content block(assistant / tool_result)에서 우리가 쓰는 필드만 느슨하게 추린다.
interface ContentBlock {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: unknown;
  tool_use_id?: string;
  content?: unknown;
  is_error?: boolean;
}

// ---------------------------------------------------------------------------
// (책임 4-b) fetch 인터셉터: ONTOLOGY_URL 로 가는 요청에만 identity 헤더 부착.
// ---------------------------------------------------------------------------
export function installCallerIdentity(identity: string): void {
  const original = globalThis.fetch;
  type FetchInput = Parameters<typeof fetch>[0];
  type FetchInit = Parameters<typeof fetch>[1];
  globalThis.fetch = ((input: FetchInput, init?: FetchInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;

    // 온톨로지 서버로 가는 요청이 아니면 그대로 통과(Anthropic/Langfuse 등).
    if (!url.startsWith(ONTOLOGY_URL)) {
      return original(input, init);
    }

    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined),
    );
    headers.set("x-caller-identity", identity);

    if (input instanceof Request) {
      return original(new Request(input, { ...init, headers }));
    }
    return original(input, { ...init, headers });
  }) as typeof fetch;
}

// ---------------------------------------------------------------------------
// (책임 1) HTTP 서버: HTML 페이지 + SSE 이벤트 스트림.
// ---------------------------------------------------------------------------
interface EventServer {
  emit: (type: string, data: unknown) => void;
  close: () => Promise<void>;
}

function startEventServer(): EventServer {
  // 온톨로지 서버(기본 3000)와 겹치지 않도록 UI 는 3001 을 기본값으로 쓴다.
  const port = Number(process.env.AGENT_UI_PORT ?? 3001);
  const clients = new Set<ServerResponse>();
  const history: string[] = []; // 늦게 접속한 클라이언트를 위해 프레임을 버퍼링.

  function emit(type: string, data: unknown): void {
    const frame = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
    history.push(frame);
    for (const res of clients) res.write(frame);
    logEvent(type, data);
  }

  const server = createServer((req, res) => {
    const url = req.url ?? "/";
    if (req.method === "GET" && (url === "/" || url.startsWith("/?"))) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(PAGE_HTML);
      return;
    }
    if (req.method === "GET" && url.startsWith("/events")) {
      res.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
        connection: "keep-alive",
      });
      for (const frame of history) res.write(frame); // 지난 이벤트 재생.
      clients.add(res);
      req.on("close", () => clients.delete(res));
      return;
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not found");
  });

  server.on("error", (err) => {
    console.error(`Agent UI server error: ${(err as Error).message}`);
  });
  server.listen(port, () => {
    console.log(`\n🌐 Agent UI + event stream → http://localhost:${port}\n`);
  });

  async function close(): Promise<void> {
    for (const res of clients) {
      try {
        res.end();
      } catch {
        // 이미 닫힌 소켓은 무시.
      }
    }
    clients.clear();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  return { emit, close };
}

// SSE 이벤트를 터미널에도 간결하게 로깅한다.
function logEvent(type: string, data: unknown): void {
  const d = data as Record<string, unknown>;
  switch (type) {
    case "meta":
      console.log(`▶ identity=${String(d.identity)}  prompt=${String(d.prompt)}`);
      break;
    case "assistant_text":
      console.log(`\n💬 ${String(d.text)}`);
      break;
    case "tool_use":
      console.log(`\n🔧 ${String(d.name)}(${JSON.stringify(d.input)})`);
      break;
    case "tool_result":
      console.log(
        `   ↳ ${d.isError ? "error" : "result"}: ${truncate(stringify(d.content), 240)}`,
      );
      break;
    case "result":
      console.log(
        `\n✅ result (${String(d.num_turns)} turns, $${Number(d.total_cost_usd ?? 0).toFixed(4)}):\n${String(d.result ?? "")}`,
      );
      break;
    case "agent_error":
      console.error(`\n❌ ${String(d.message)}`);
      break;
    default:
      break;
  }
}

function stringify(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

// ---------------------------------------------------------------------------
// SDK 메시지 → SSE 이벤트 변환.
// ---------------------------------------------------------------------------
function handleMessage(
  message: SDKMessage,
  emit: (type: string, data: unknown) => void,
): void {
  switch (message.type) {
    case "assistant": {
      const blocks = message.message.content as unknown as ContentBlock[];
      for (const block of blocks) {
        if (block.type === "text") {
          emit("assistant_text", { text: block.text ?? "" });
        } else if (block.type === "tool_use") {
          emit("tool_use", {
            id: block.id,
            name: block.name,
            input: block.input,
          });
        }
      }
      break;
    }
    case "user": {
      const content = message.message.content;
      if (Array.isArray(content)) {
        for (const block of content as unknown as ContentBlock[]) {
          if (block.type === "tool_result") {
            emit("tool_result", {
              toolUseId: block.tool_use_id,
              content: block.content,
              isError: block.is_error ?? false,
            });
          }
        }
      }
      break;
    }
    case "result": {
      const r = message as unknown as {
        subtype: string;
        is_error: boolean;
        num_turns: number;
        total_cost_usd: number;
        duration_ms: number;
        result?: string;
      };
      emit("result", {
        subtype: r.subtype,
        is_error: r.is_error,
        num_turns: r.num_turns,
        total_cost_usd: r.total_cost_usd,
        duration_ms: r.duration_ms,
        result: r.result,
      });
      break;
    }
    default:
      break;
  }
}

// ---------------------------------------------------------------------------
// (책임 3) 컨텍스트 조립: COURSE_NOW 오버라이드 날짜 + 온톨로지 스키마.
// ---------------------------------------------------------------------------
async function buildContext(): Promise<string> {
  const courseNow = process.env.COURSE_NOW;
  const dateBlock = courseNow
    ? [
        "# Override date (COURSE_NOW)",
        `COURSE_NOW=${courseNow}`,
        `Treat ${courseNow} as the current date ("now") for ALL time-relative reasoning about ontology data — "overdue", "recent", "days since/until", scheduling, staleness. Do NOT use the real wall-clock date; the ontology server's clock is pinned to this same override.`,
      ].join("\n")
    : "# Override date (COURSE_NOW)\nCOURSE_NOW is not set — using the real current date.";

  let schemaBlock: string;
  try {
    schemaBlock = await buildSchemaBlock(ONTOLOGY_URL);
  } catch (err) {
    schemaBlock = `Could not load schema from ${ONTOLOGY_URL}: ${(err as Error).message}`;
  }

  // 스키마를 <ontology-schema> 태그로 감싸 시스템 프롬프트 맨 앞에 둔다.
  const schemaSection = `<ontology-schema>\n${schemaBlock}\n</ontology-schema>`;

  return `${schemaSection}\n\n${dateBlock}`;
}

// 우리 컨텍스트를 caller 가 넘긴 systemPrompt 와 병합한다(우리 것이 항상 앞).
function mergeSystemPrompt(
  context: string,
  caller: Options["systemPrompt"],
): Options["systemPrompt"] {
  if (caller === undefined) return context;
  if (typeof caller === "string") return `${context}\n\n${caller}`;
  if (Array.isArray(caller)) return [context, ...caller];
  // preset 객체: append 뒤에 우리 컨텍스트를 이어붙인다.
  return {
    ...caller,
    append: caller.append ? `${caller.append}\n\n${context}` : context,
  };
}

// ---------------------------------------------------------------------------
// (권한) 우리 MCP 툴만 허용, 그 외는 즉시 거부.
// ---------------------------------------------------------------------------
const gateToOntology: CanUseTool = async (toolName, input) => {
  if (toolName.startsWith("mcp__ontology__")) {
    return { behavior: "allow", updatedInput: input };
  }
  return {
    behavior: "deny",
    message: `Tool "${toolName}" is not permitted — this agent may only use the ontology MCP tools.`,
  };
};

// ---------------------------------------------------------------------------
// 진입점.
// ---------------------------------------------------------------------------
export async function runAgent({
  identity,
  prompt,
  tools,
  options,
}: RunAgentParams): Promise<void> {
  // (4-b) 온톨로지 요청에 identity 헤더를 붙이는 인터셉터를 가장 먼저 설치한다.
  installCallerIdentity(identity);

  // (1) UI/이벤트 서버 시작.
  const server = startEventServer();
  server.emit("meta", { identity, prompt });

  // (3) 오버라이드 날짜 + 스키마 컨텍스트.
  const context = await buildContext();

  // 에이전트가 넘긴 tools 로 MCP 서버와 allowedTools 를 구성한다.
  const ontologyServer = createSdkMcpServer({
    name: MCP_SERVER_NAME,
    tools,
  });
  const toolNames = tools.map((t) => `mcp__${MCP_SERVER_NAME}__${t.name}`);

  // caller 옵션을 펼친 뒤, 보안·컨텍스트 관련 필드는 우리가 덮어써서(약화 방지)
  // 정책을 강제한다. 우리 툴은 질문 없이 허용(allowedTools)하고, gateToOntology
  // 로 그 외 툴/서버는 즉시 거부하며, Bash/Read 는 명시적으로 금지한다.
  const finalOptions: Options = {
    ...options,
    mcpServers: {
      ...(options?.mcpServers ?? {}),
      [MCP_SERVER_NAME]: ontologyServer,
    },
    systemPrompt: mergeSystemPrompt(context, options?.systemPrompt),
    allowedTools: [...toolNames, ...(options?.allowedTools ?? [])],
    disallowedTools: [
      ...new Set(["Bash", "Read", ...(options?.disallowedTools ?? [])]),
    ],
    canUseTool: gateToOntology,
    permissionMode: options?.permissionMode ?? "default",
  };

  // (2) identity 로 명명된 루트 스팬 아래에서 실행 → Langfuse 트레이스 이름이 된다.
  const tracer = trace.getTracer("fc-agents");
  let exitCode = 0;

  await tracer.startActiveSpan(identity, async (span) => {
    try {
      for await (const message of query({ prompt, options: finalOptions })) {
        handleMessage(message, server.emit);
      }
    } catch (err) {
      exitCode = 1;
      server.emit("agent_error", { message: (err as Error).message });
      span.recordException(err as Error);
    } finally {
      span.end();
    }
  });

  server.emit("done", {});

  // 남은 트레이스를 flush 하고, 클라이언트를 닫은 뒤 프로세스를 종료한다.
  await sdk.shutdown();
  await server.close();
  process.exit(exitCode);
}

// 자체 완결형(외부 리소스 0) HTML 페이지. identity/prompt 는 meta 이벤트로 받는다.
// 주의: 이 문자열 안에는 `${` 시퀀스를 두지 않는다(템플릿 리터럴 보간 방지).
const PAGE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>fc-agent</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.55 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
         background: #0b0e14; color: #d7dce5; }
  header { position: sticky; top: 0; padding: 14px 20px; background: #10141d;
           border-bottom: 1px solid #1e2634; display: flex; align-items: center; gap: 14px; }
  header h1 { font-size: 14px; margin: 0; color: #7aa2f7; letter-spacing: .5px; }
  #identity { color: #9ece6a; }
  #status { margin-left: auto; color: #e0af68; font-size: 12px; }
  #prompt { padding: 12px 20px; color: #a9b1c6; border-bottom: 1px solid #1e2634;
            white-space: pre-wrap; }
  #log { padding: 18px 20px; display: flex; flex-direction: column; gap: 12px; }
  .entry { border: 1px solid #1e2634; border-radius: 8px; overflow: hidden; }
  .entry .hd { padding: 7px 12px; font-size: 12px; letter-spacing: .3px;
               background: #141a26; border-bottom: 1px solid #1e2634; }
  .entry .txt { padding: 12px; white-space: pre-wrap; }
  .entry pre { margin: 0; padding: 12px; overflow-x: auto; white-space: pre-wrap;
               word-break: break-word; }
  .assistant { border-color: #2a3550; }
  .assistant .txt { color: #e6ebf5; }
  .tooluse .hd { color: #7dcfff; }
  .toolresult .hd { color: #9ece6a; }
  .toolresult.err .hd, .agenterror .hd { color: #f7768e; }
  .result { border-color: #33502f; }
  .result .hd { color: #9ece6a; }
  .result .meta { padding: 8px 12px; font-size: 12px; color: #6b7488;
                  border-top: 1px solid #1e2634; }
  .empty { color: #6b7488; }
</style>
</head>
<body>
  <header>
    <h1>fc-agent</h1>
    <span id="identity">…</span>
    <span id="status">● connecting</span>
  </header>
  <div id="prompt" class="empty">waiting for prompt…</div>
  <div id="log"></div>
<script>
  var logEl = document.getElementById('log');
  var statusEl = document.getElementById('status');
  function esc(s){ return String(s).replace(/[&<>]/g, function(c){
    return c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'; }); }
  function add(cls, html){
    var d = document.createElement('div');
    d.className = 'entry ' + cls;
    d.innerHTML = html;
    logEl.appendChild(d);
    window.scrollTo(0, document.body.scrollHeight);
  }
  function fmt(c){
    if (typeof c === 'string') return c;
    try { return JSON.stringify(c, null, 2); } catch(e){ return String(c); }
  }
  var es = new EventSource('/events');
  es.addEventListener('open', function(){ statusEl.textContent = '● running'; });
  es.addEventListener('meta', function(e){
    var d = JSON.parse(e.data);
    document.getElementById('identity').textContent = d.identity;
    var p = document.getElementById('prompt');
    p.textContent = d.prompt; p.className = '';
  });
  es.addEventListener('assistant_text', function(e){
    add('assistant', '<div class="txt">' + esc(JSON.parse(e.data).text) + '</div>');
  });
  es.addEventListener('tool_use', function(e){
    var d = JSON.parse(e.data);
    add('tooluse', '<div class="hd">🔧 ' + esc(d.name) + '</div><pre>' +
        esc(JSON.stringify(d.input, null, 2)) + '</pre>');
  });
  es.addEventListener('tool_result', function(e){
    var d = JSON.parse(e.data);
    add('toolresult' + (d.isError ? ' err' : ''),
        '<div class="hd">↳ ' + (d.isError ? 'tool error' : 'tool result') +
        '</div><pre>' + esc(fmt(d.content)) + '</pre>');
  });
  es.addEventListener('result', function(e){
    var d = JSON.parse(e.data);
    var cost = (d.total_cost_usd == null ? 0 : d.total_cost_usd).toFixed(4);
    add('result', '<div class="hd">✅ Final result</div><div class="txt">' +
        esc(d.result || '') + '</div><div class="meta">' + d.num_turns +
        ' turns · $' + cost + ' · ' + d.duration_ms + 'ms</div>');
  });
  es.addEventListener('agent_error', function(e){
    add('agenterror', '<div class="hd">❌ error</div><pre>' +
        esc(JSON.parse(e.data).message) + '</pre>');
  });
  es.addEventListener('done', function(){
    statusEl.textContent = '● done';
    es.close();
  });
</script>
</body>
</html>`;
