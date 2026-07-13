import { ONTOLOGY_URL } from "../../config.ts";

// 액션 invoke 라우트 호출 결과. tool() 핸들러가 반환하는 CallToolResult 와
// 구조적으로 호환되는 최소 형태(문자열 content + 선택적 isError)만 쓴다.
type ToolResult = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

// 온톨로지 액션 invoke 라우트를 호출하는 공용 헬퍼.
// POST ${ONTOLOGY_URL}/api/objects/${type}/${id}/actions/${action}
// body(params)는 그대로 JSON 으로 전송되며, 서버가 parameter_schema 로 검증한다.
export async function invokeAction(
  type: string,
  id: string,
  action: string,
  params: Record<string, unknown>,
): Promise<ToolResult> {
  const url = `${ONTOLOGY_URL}/api/objects/${encodeURIComponent(
    type,
  )}/${encodeURIComponent(id)}/actions/${encodeURIComponent(action)}`;

  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(params),
    });
  } catch (err) {
    return {
      content: [
        {
          type: "text",
          text: `Request to ${url} failed: ${(err as Error).message}`,
        },
      ],
      isError: true,
    };
  }

  const text = await res.text();
  if (!res.ok) {
    return {
      content: [
        { type: "text", text: `Action failed (HTTP ${res.status}): ${text}` },
      ],
      isError: true,
    };
  }

  return { content: [{ type: "text", text }] };
}
