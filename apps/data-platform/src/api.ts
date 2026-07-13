import type {
  AuditResponse,
  InstanceDetail,
  InstanceListResponse,
  ObjectType,
  TypeBundle,
  TypeListResponse,
} from "./types.ts";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { "content-type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // 본문이 JSON 이 아니면 상태 문자열을 쓴다.
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export function listTypes(): Promise<TypeListResponse> {
  return request<TypeListResponse>("/api/objects/meta/types");
}

export function getTypeBundle(apiName: string): Promise<TypeBundle> {
  return request<TypeBundle>(
    `/api/objects/meta/types/${encodeURIComponent(apiName)}`,
  );
}

export function getInstances(type: string): Promise<InstanceListResponse> {
  return request<InstanceListResponse>(
    `/api/objects/${encodeURIComponent(type)}`,
  );
}

export function getInstance(
  type: string,
  id: string,
): Promise<InstanceDetail> {
  return request<InstanceDetail>(
    `/api/objects/${encodeURIComponent(type)}/${encodeURIComponent(id)}`,
  );
}

export function getAudit(type: string, id: string): Promise<AuditResponse> {
  return request<AuditResponse>(
    `/api/objects/${encodeURIComponent(type)}/${encodeURIComponent(id)}/audit`,
  );
}

export interface ActionInvokeResult {
  ok: boolean;
  action: string;
  result: unknown;
}

export function invokeAction(
  type: string,
  id: string,
  actionApiName: string,
  params: Record<string, unknown>,
): Promise<ActionInvokeResult> {
  return request<ActionInvokeResult>(
    `/api/objects/${encodeURIComponent(type)}/${encodeURIComponent(
      id,
    )}/actions/${encodeURIComponent(actionApiName)}`,
    { method: "POST", body: JSON.stringify(params) },
  );
}

export function patchType(
  apiName: string,
  patch: { name?: string; description?: string | null },
): Promise<ObjectType> {
  return request<ObjectType>(
    `/api/objects/meta/types/${encodeURIComponent(apiName)}`,
    { method: "PATCH", body: JSON.stringify(patch) },
  );
}
