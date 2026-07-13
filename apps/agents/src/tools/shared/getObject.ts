import { tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { ONTOLOGY_URL } from "../../config.ts";

// get_object — 온톨로지 오브젝트를 타입 + id 로 단건 조회한다.
// `${ONTOLOGY_URL}/api/objects/${type}/${id}` 로 GET 한다.
export const getObjectTool = tool(
  "get_object",
  "Get a single ontology object by its type and id. " +
    "Returns the instance (in the Object type's API shape).",
  {
    type: z
      .string()
      .describe("The Object type's API name, e.g. 'batch' or 'operator'."),
    id: z
      .string()
      .describe("The object's instance id, e.g. 'T-12' or 'REC-LAGER-V3'."),
  },
  async (args) => {
    const url = `${ONTOLOGY_URL}/api/objects/${encodeURIComponent(
      args.type,
    )}/${encodeURIComponent(args.id)}`;

    let res: Response;
    try {
      res = await fetch(url);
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
          { type: "text", text: `Get failed (HTTP ${res.status}): ${text}` },
        ],
        isError: true,
      };
    }

    return { content: [{ type: "text", text }] };
  },
);
