import {
  failRemotionJob,
  heartbeatRemotionJob,
  readRemotionVideo,
  requestRemotionVideo,
  uploadRemotionVideo,
} from "@/lib/visits-server";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ code: string }> };
export async function GET(request: Request, { params }: Context) {
  return readRemotionVideo(request, (await params).code);
}
export const HEAD = GET;
export async function POST(request: Request, { params }: Context) {
  return requestRemotionVideo(request, (await params).code);
}
export async function PUT(request: Request, { params }: Context) {
  return uploadRemotionVideo(request, (await params).code);
}
export async function PATCH(request: Request, { params }: Context) {
  const { code } = await params;
  const action = request.headers.get("X-Remotion-Action");
  return action === "heartbeat"
    ? heartbeatRemotionJob(request, code)
    : failRemotionJob(request, code);
}
