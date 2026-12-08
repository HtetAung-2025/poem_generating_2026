export const dynamic = "force-dynamic";

export function GET() {
  return new Response("Visitor ID creation has been moved to the separate visitor-id-system project.\n\nUse /api/visits/[code] to retrieve existing IDs.", {
    status: 200,
    headers: { "Content-Type": "text/plain" }
  });
}
