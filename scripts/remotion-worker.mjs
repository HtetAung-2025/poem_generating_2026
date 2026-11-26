import { createReadStream } from "node:fs";
import { mkdir, mkdtemp, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { boundedInteger, defaultRenderConcurrency, readWorkerEnvironment } from "./remotion-settings.mjs";
import { checkRenderSpace, createRenderResources, createStoryRenderer, UploadError, uploadWithRetry } from "./remotion-renderer.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = new Map();
for (let index = 2; index < process.argv.length; index += 1) {
  const [key, inlineValue] = process.argv[index].split("=", 2);
  if (!key.startsWith("--")) continue;
  const value = inlineValue ?? process.argv[index + 1];
  if (!inlineValue && value && !value.startsWith("--")) index += 1;
  if (value) args.set(key, value);
}

const settings = readWorkerEnvironment(new URL("../", import.meta.url));
const apiOrigin = new URL(settings.apiUrl).origin;
const apiHost = new URL(apiOrigin).hostname;
const workerSecret = settings.secret?.trim();
const workers = boundedInteger(args.get("--workers"), 1, 4, "--workers");
const renderConcurrency = boundedInteger(args.get("--render-concurrency"),
  defaultRenderConcurrency(workers), 4, "--render-concurrency");
const idlePollMs = 1_500;
const heartbeatMs = 45_000;
const resources = createRenderResources(projectRoot);
const renderers = Array.from({ length: workers }, () => createStoryRenderer(resources, renderConcurrency));
let stopping = false;

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    stopping = true;
    void Promise.all(renderers.map((renderer) => renderer.close()));
  });
}

if (!workerSecret && !["127.0.0.1", "localhost", "::1"].includes(apiHost)) {
  throw new Error("Set REMOTION_WORKER_SECRET when connecting the renderer to a non-local app.");
}

function headers(extra = {}) {
  return {
    ...(workerSecret ? { Authorization: `Bearer ${workerSecret}` } : {}),
    ...extra,
  };
}

async function request(pathname, init = {}) {
  return fetch(new URL(pathname, apiOrigin), {
    cache: "no-store",
    ...init,
    headers: headers(init.headers),
    signal: AbortSignal.timeout(30_000),
  });
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function claimJob() {
  const response = await request("/api/remotion/jobs/claim", { method: "POST" });
  if (response.status === 204) return null;
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.job) {
    throw new Error(result?.error ?? `Could not claim a render job (HTTP ${response.status}).`);
  }
  return result.job;
}

async function sendJobUpdate(job, action, body) {
  return request(`/api/visits/${encodeURIComponent(job.visitorCode)}/remotion-video`, {
    method: action === "complete" ? "PUT" : "PATCH",
    headers: {
      "Content-Type": action === "complete" ? "video/mp4" : "application/json",
      "X-Remotion-Job-Id": job.jobId,
      "X-Remotion-Lease-Id": job.leaseId,
      ...(action === "heartbeat" ? { "X-Remotion-Action": "heartbeat" } : {}),
    },
    body,
    duplex: action === "complete" ? "half" : undefined,
  });
}

async function processJob(job, renderer) {
  const startedAt = performance.now();
  let outputDirectory;

  const heartbeat = setInterval(() => {
    void sendJobUpdate(job, "heartbeat", JSON.stringify({ jobId: job.jobId, leaseId: job.leaseId }))
      .then(async (response) => {
        if (!response.ok) console.error(`Remotion job heartbeat was rejected (HTTP ${response.status}).`);
        await response.body?.cancel();
      })
      .catch(() => console.error("Could not renew the Remotion render lease."));
  }, heartbeatMs);
  heartbeat.unref();

  try {
    const cacheRoot = path.join(projectRoot, ".sites-runtime", "remotion-jobs");
    await mkdir(cacheRoot, { recursive: true });
    outputDirectory = await mkdtemp(path.join(cacheRoot, "render-"));
    const outputPath = path.join(outputDirectory, "story.mp4");
    await renderer.render({
      ...job.storyData,
      coverImage: job.storyData.coverImage ? new URL(job.storyData.coverImage, apiOrigin).href : null,
    }, outputPath);
    const video = await stat(outputPath);
    // Each attempt opens a fresh stream of the same finished MP4. Upload errors
    // do not restart Chromium or render another 450 frames.
    await uploadWithRetry(async () => {
      const stream = createReadStream(outputPath);
      try { return await sendJobUpdate(job, "complete", stream); }
      finally { stream.destroy(); }
    });
    console.log(JSON.stringify({
      event: "remotion_render_completed",
      title: job.storyData.novelTitle,
      durationSeconds: Number(((performance.now() - startedAt) / 1000).toFixed(2)),
      outputBytes: video.size,
    }));
  } catch (error) {
    if (stopping) return; // A future worker recovers the interrupted lease.
    console.error("Remotion render or upload failed:", error instanceof Error ? error.message : "Unknown error");
    const response = await sendJobUpdate(
      job,
      "failed",
      JSON.stringify({
        jobId: job.jobId, leaseId: job.leaseId,
        retryable: !(error instanceof UploadError && !error.retryable) &&
          !/ENOSPC|no space left/i.test(error instanceof Error ? error.message : ""),
      }),
    );
    if (!response.ok) {
      console.error(`Could not persist Remotion failure status (HTTP ${response.status}).`);
    }
    await response.body?.cancel();
  } finally {
    clearInterval(heartbeat);
    // Only this job's new temporary directory is removed. Private saved videos
    // remain in storage, and existing outputs/remotion-jobs artifacts are kept.
    if (outputDirectory) await rm(outputDirectory, { recursive: true, force: true });
  }
}

async function workerLoop(workerIndex) {
  let previousError = "";
  const renderer = renderers[workerIndex - 1];
  while (!stopping) {
    try {
      const space = await checkRenderSpace(projectRoot);
      if (!space.available) {
        const message = "Remotion paused: free at least 2 GiB on the render disk. Queued videos are kept; browser previews remain available.";
        if (previousError !== message) console.error(message);
        previousError = message;
        await delay(10_000);
        continue;
      }
      // Prepare once before taking a visitor's job, not on every request.
      await renderer.prepare();
      if (stopping) break;
      const job = await claimJob();
      previousError = "";
      if (job) {
        console.log(`Worker ${workerIndex} claimed a visitor render job.`);
        await processJob(job, renderer);
        continue;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Remotion worker request failed.";
      if (message !== previousError) {
        console.error(`Remotion worker could not continue: ${message}. Retrying automatically.`);
        previousError = message;
      }
    }
    await delay(idlePollMs);
  }
}

console.log(`Remotion worker ready: ${workers} reusable renderer(s), ${renderConcurrency} parallel frames per render.`);
await Promise.all(Array.from({ length: workers }, (_, index) => workerLoop(index + 1)));
await Promise.all(renderers.map((renderer) => renderer.close()));
await resources.close();
