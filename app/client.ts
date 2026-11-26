import type { Selections, Visit } from "@/lib/visit-types";

type ResponseData = {
  visit: Visit;
  result?: "duplicate" | "encounter" | "finished" | "started";
};

export async function visitRequest(path: string, init?: RequestInit): Promise<ResponseData> {
  let response: Response;
  try {
    response = await fetch(`/api/visits${path}`, { cache: "no-store", ...init });
  } catch {
    throw new Error("通信できませんでした。接続を確認して、もう一度お試しください。");
  }
  const data = await response.json().catch(() => null) as (ResponseData & { error?: string }) | null;
  if (!response.ok || !data?.visit) {
    throw new Error(data?.error || "通信が完了しませんでした。もう一度お試しください。");
  }
  return data;
}

const json = (data: object): RequestInit => ({
  method: "POST", body: JSON.stringify(data), headers: { "Content-Type": "application/json" }
});

export const createVisit = (selections: Selections, requestKey: string, name?: string) =>
  visitRequest("", json({ selections, requestKey, name }));

export const action = (code: string, name: string, data?: object) =>
  visitRequest(`/${code}`, json({ ...data, action: name }));

export const requestRemotionVideo = (code: string, retry = false) =>
  visitRequest(`/${code}/remotion-video`, json({ retry }));
