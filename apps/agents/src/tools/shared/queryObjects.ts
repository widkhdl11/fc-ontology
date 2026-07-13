import { tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { ONTOLOGY_URL } from "../../config.ts";

// 지원하는 필터 연산자 — 서버 쪽 화이트리스트와 일치해야 한다.
const FILTER_OPS = [
  "eq",
  "neq",
  "gt",
  "gte",
  "lt",
  "lte",
  "in",
  "contains",
  "isNull",
  "isNotNull",
] as const;

const filterSchema = z.object({
  property: z.string().describe("필터를 걸 property 의 API name"),
  op: z
    .enum(FILTER_OPS)
    .describe(
      "비교 연산자. isNull/isNotNull 은 value 가 필요 없고, in 은 value 로 배열을 받는다.",
    ),
  value: z
    .unknown()
    .optional()
    .describe("비교할 값. op 가 in 이면 배열, isNull/isNotNull 이면 생략."),
});

// query_objects — 온톨로지 오브젝트를 타입 + 선택적 필터로 조회한다.
// `${ONTOLOGY_URL}/api/objects/${type}/query` 로 필터를 JSON body 에 담아 POST 한다.
export const queryObjectsTool = tool(
  "query_objects",
  "Query ontology objects of a given type with optional filters. " +
    "Returns matching instances (in the Object type's API shape).",
  {
    type: z
      .string()
      .describe("The Object type's API name, e.g. 'batch' or 'operator'."),
    filters: z
      .array(filterSchema)
      .optional()
      .describe(
        "Optional filters, ANDed together. Each is { property, op, value }.",
      ),
    limit: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("Optional maximum number of results to return."),
  },
  async (args) => {
    const url = `${ONTOLOGY_URL}/api/objects/${encodeURIComponent(args.type)}/query`;

    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          filters: args.filters ?? [],
          limit: args.limit,
        }),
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
          { type: "text", text: `Query failed (HTTP ${res.status}): ${text}` },
        ],
        isError: true,
      };
    }

    return { content: [{ type: "text", text }] };
  },
);
