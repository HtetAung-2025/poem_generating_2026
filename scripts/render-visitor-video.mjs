const args = process.argv.slice(2);
const options = new Map();
for (let index = 0; index < args.length; index += 1) {
  const [key, inlineValue] = args[index].split("=", 2);
  if (!key.startsWith("--")) continue;
  if (key === "--retry") {
    options.set(key, "true");
    continue;
  }
  const value = inlineValue ?? args[index + 1];
  if (!inlineValue && value && !value.startsWith("--")) index += 1;
  if (value) options.set(key, value);
}

const visitorId = (options.get("--visitor-id") ?? "").toUpperCase().replace(/[-\s]/g, "");
const apiOrigin = new URL(process.env.NOVEL_API_URL ?? "http://127.0.0.1:8787").origin;
const retry = options.has("--retry");

function fail(message) {
  throw new Error(message);
}

async function requestRender() {
  if (!/^[A-HJ-NP-Z2-9]{10}$/.test(visitorId)) {
    fail("Usage: npm run remotion:render:visitor -- --visitor-id <visitor-code> [--retry]");
  }
  const response = await fetch(new URL(`/api/visits/${visitorId}/remotion-video`, apiOrigin), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ retry }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.visit) {
    fail(result?.error ?? `Could not queue the visitor render (HTTP ${response.status}).`);
  }
  return result.visit.remotionVideoStatus;
}

try {
  const initialStatus = await requestRender();
  if (initialStatus === "completed") {
    console.log("This visitor already has a completed Remotion video; no duplicate was queued.");
    process.exit(0);
  }
  console.log(`Visitor render status: ${initialStatus}. Waiting for the Remotion worker.`);
  while (true) {
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    const response = await fetch(new URL(`/api/visits/${visitorId}/remotion-status`, apiOrigin), {
      cache: "no-store",
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.status) {
      fail(result?.error ?? `Could not read render status (HTTP ${response.status}).`);
    }
    if (result.status === "completed") {
      console.log("The visitor's private Remotion video is ready.");
      break;
    }
    if (result.status === "failed") {
      fail(result.message ?? "Remotion rendering failed. Re-run with --retry to try again.");
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
