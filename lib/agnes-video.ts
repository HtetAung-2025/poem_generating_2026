const API = "https://apihub.agnes-ai.com";
const MODEL = "agnes-video-2.5-flash";

type AgnesResult = {
  video_id?: string;
  status?: string;
  url?: string;
};

export type VideoFailure = "key" | "access" | "credits" | "capacity" | "limit" | "gateway_limit" | "quota" |
  "request" | "connection" | "timeout" | "result";

export class VideoProviderError extends Error {
  constructor(readonly status: number, readonly reason: VideoFailure, readonly retryAt: number | null = null) {
    super("The video service could not complete the request.");
  }
}

function responseFailure(status: number, body: string): VideoFailure {
  if (/video_queue_full|(?:queue|query)\s+(?:is\s+)?full|capacity\s+(?:exceeded|unavailable)/i.test(body)) return "capacity";
  if (status === 429 && /error code\s*:\s*1015\b/i.test(body)) return "gateway_limit";
  if (status === 429 && /quota_exceeded|insufficient_quota|(?:daily|monthly)\s+(?:usage\s+)?(?:quota|limit)/i.test(body)) return "quota";
  if (status === 429 || /rate_limit_exceeded/i.test(body)) return "limit";
  if (status === 401 || /invalid token|invalid_api_key|token status is unavailable/i.test(body)) return "key";
  if (status === 402 || /insufficient_(?:balance|credit)|insufficient balance/i.test(body)) return "credits";
  if (status === 403) return body.trimStart().startsWith("<") ? "connection" : "access";
  if (status === 400 || status === 422) return "request";
  if (status === 408 || status === 504) return "timeout";
  return "connection";
}

function retryTime(value: string | null) {
  if (!value) return null;
  const now = Date.now();
  const time = /^\d+$/.test(value) ? now + Number(value) * 1000 : Date.parse(value);
  return Number.isFinite(time) && time > now ? time : null;
}

async function requestVideo(path: string, apiKey: string, payload?: object): Promise<AgnesResult> {
  const token = apiKey.trim().replace(/^(["'])([\s\S]*)\1$/, "$2").replace(/^Bearer\s+/i, "").trim();
  let response: Response;
  try {
    response = await fetch(API + path, {
      method: payload ? "POST" : "GET",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: payload ? JSON.stringify(payload) : undefined,
      redirect: "manual",
      signal: AbortSignal.timeout(15_000)
    });
  } catch (error) {
    const timeout = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new VideoProviderError(0, timeout ? "timeout" : "connection");
  }
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new VideoProviderError(
      response.status,
      responseFailure(response.status, body.slice(0, 4096)),
      retryTime(response.headers.get("Retry-After"))
    );
  }
  const result = await response.json().catch(() => null) as AgnesResult | null;
  if (!result || typeof result !== "object") throw new VideoProviderError(response.status, "result");
  return result;
}

export async function submitVideo(apiKey: string, genre: string, scenes: string[]) {
  const prompt = [
    "A single 12-second vertical live-action short film set in a Japanese story world. Photorealistic fictional adult actors perform the story through natural gestures and facial expressions.",
    `Genre: ${genre}.`,
    "Use the same lead actor and costume throughout. Show the following actions in order, using about four seconds per beat. Keep actors visible and in focus. No on-screen text, captions, or title cards.",
    ...scenes
  ].join("\n");
  const result = await requestVideo("/v1/videos", apiKey, {
    model: MODEL,
    prompt,
    mode: "text",
    seconds: "12",
    size: "720P",
    aspect_ratio: "9:16",
    n: 1
  });
  if (typeof result.video_id !== "string" || !result.video_id) throw new VideoProviderError(200, "result");
  return result.video_id;
}

export async function getVideoResult(apiKey: string, id: string) {
  const query = new URLSearchParams({ video_id: id, model_name: MODEL });
  const result = await requestVideo(`/agnesapi?${query}`, apiKey);
  if (result.status === "failed") return { status: "failed" } as const;
  if (result.status === "completed") {
    return result.url ? { status: "ready", url: result.url } as const : { status: "failed" } as const;
  }
  return { status: "processing" } as const;
}
