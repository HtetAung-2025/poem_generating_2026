import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { build } from "esbuild";

const bundle = await build({
  entryPoints: [new URL("../lib/visits-server.ts", import.meta.url).pathname],
  bundle: true, platform: "node", format: "cjs", write: false,
  plugins: [{ name: "test-environment", setup(builder) {
    builder.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: "env", namespace: "test-env" }));
    builder.onLoad({ filter: /.*/, namespace: "test-env" }, () => ({ contents: `export const env = {
      SUPABASE_URL: "https://storage.invalid", SUPABASE_SECRET_KEY: "test-secret",
      REMOTION_WORKER_SECRET: "test-worker-secret"
    };` }));
  } }],
});
const compiled = { exports: {} };
new Function("module", "exports", "require", bundle.outputFiles[0].text)(compiled, compiled.exports, createRequire(import.meta.url));
const { claimRemotionJob, failRemotionJob, heartbeatRemotionJob, uploadRemotionVideo, readBookEdition } = compiled.exports;
const jobId = "11111111-1111-4111-8111-111111111111";
const leaseId = "22222222-2222-4222-8222-222222222222";
const bookId = "33333333-3333-4333-8333-333333333333";

function row(state = { status: "pending", jobId, attempt: 1 }) {
  return {
    id: bookId, code: "AB23456789", visitor_name: "遥", selections: "{}", genre: "幻想文学",
    original: "null", current: "null", drafts: "[]", encounters: "[]", revision: 1, finished_at: 1,
    video_status: "idle", video_job: null, video_key: null, video_started: null, video_type: null,
    final_story: JSON.stringify({ title: "窓の約束", body: "窓を開いた。\n\n手紙を読んだ。\n\n父の字だと気づいた。\n\n返事を書いた。", count: 30, accent: "original", videoLines: [], remotionVideo: state }),
  };
}

function services(t, rows) {
  const writes = [];
  const uploads = [];
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const parsed = new URL(url);
    assert.equal(parsed.hostname, "storage.invalid");
    if (parsed.pathname.startsWith("/storage/")) {
      uploads.push(parsed.pathname);
      return new Response(null, { status: 200 });
    }
    assert.equal(parsed.pathname, "/rest/v1/visits");
    if (init.method === "PATCH") {
      const target = rows.find((item) => `eq.${item.id}` === parsed.searchParams.get("id") &&
        `eq.${item.revision}` === parsed.searchParams.get("revision"));
      if (!target) return Response.json([]);
      const values = JSON.parse(init.body);
      Object.assign(target, values);
      writes.push(values);
      return Response.json([{ id: target.id }]);
    }
    const status = parsed.searchParams.get("final_story")?.match(/"status":"(pending|rendering)"/u)?.[1];
    return Response.json(rows.filter((item) =>
      (!parsed.searchParams.has("id") || `eq.${item.id}` === parsed.searchParams.get("id")) &&
      (!parsed.searchParams.has("code") || `eq.${item.code}` === parsed.searchParams.get("code")) &&
      (!status || JSON.parse(item.final_story).remotionVideo.status === status)));
  });
  return { writes, uploads };
}

function request({ body, upload = false, authorized = true, job = jobId, lease = leaseId } = {}) {
  const bytes = new Uint8Array(32);
  bytes.set([102, 116, 121, 112], 4);
  return new Request("https://app.invalid/api/remotion", {
    method: upload ? "PUT" : "POST",
    headers: {
      ...(authorized ? { Authorization: "Bearer test-worker-secret" } : {}),
      "Content-Type": upload ? "video/mp4" : "application/json",
      "X-Remotion-Job-Id": job, "X-Remotion-Lease-Id": lease,
    },
    body: upload ? bytes : JSON.stringify({ jobId: job, leaseId: lease, ...body }),
  });
}

test("concurrent workers claim different jobs and never duplicate a visitor's active job", async (t) => {
  const first = row();
  const second = { ...row(), id: "44444444-4444-4444-8444-444444444444", code: "CD23456789", finished_at: 2 };
  services(t, [first, second]);
  const results = await Promise.all([claimRemotionJob(request()), claimRemotionJob(request())]);
  const jobs = await Promise.all(results.map((result) => result.json()));
  assert.equal(new Set(jobs.map(({ job }) => job.visitorCode)).size, 2);
  assert.equal((await claimRemotionJob(request())).status, 204);
});

test("an interrupted lease is recovered automatically and the stale renderer cannot upload", async (t) => {
  const saved = row({ status: "rendering", jobId, leaseId, attempt: 1, leaseUntil: Date.now() - 1 });
  const { uploads } = services(t, [saved]);
  assert.equal((await (await readBookEdition(bookId)).json()).visit.remotionVideoStatus, "pending");
  const claimed = await (await claimRemotionJob(request())).json();
  assert.notEqual(claimed.job.jobId, jobId);
  assert.notEqual(claimed.job.leaseId, leaseId);
  assert.equal(JSON.parse(saved.final_story).remotionVideo.attempt, 2);
  assert.equal((await uploadRemotionVideo(request({ upload: true }), saved.code)).status, 409);
  assert.equal(uploads.length, 0);
});

test("transient failures retry with a delay and stop after three render attempts", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const saved = row({ status: "rendering", jobId, leaseId, attempt: 1, leaseUntil: now + 300_000 });
  services(t, [saved]);
  let current = { jobId, leaseId };
  for (let attempt = 1; attempt <= 3; attempt++) {
    const result = await (await failRemotionJob(request({ job: current.jobId, lease: current.leaseId }), saved.code)).json();
    assert.equal(result.visit.remotionVideoStatus, attempt < 3 ? "pending" : "failed");
    assert.equal((await claimRemotionJob(request())).status, 204);
    if (attempt < 3) {
      now += 10_001;
      current = (await (await claimRemotionJob(request())).json()).job;
    }
  }
  assert.equal(JSON.parse(saved.final_story).remotionVideo.attempt, 3);
});

test("permanent errors and repeatedly interrupted jobs do not loop forever", async (t) => {
  const saved = row({ status: "rendering", jobId, leaseId, attempt: 1, leaseUntil: Date.now() + 300_000 });
  services(t, [saved]);
  await failRemotionJob(request({ body: { retryable: false } }), saved.code);
  assert.equal(JSON.parse(saved.final_story).remotionVideo.status, "failed");
  saved.final_story = row({ status: "rendering", jobId, leaseId, attempt: 3, leaseUntil: Date.now() - 1 }).final_story;
  assert.equal((await claimRemotionJob(request())).status, 204);
  assert.equal(JSON.parse(saved.final_story).remotionVideo.status, "failed");
});

test("retrying a committed upload after losing its response succeeds without a second storage write", async (t) => {
  const saved = row({ status: "rendering", jobId, leaseId, attempt: 1, leaseUntil: Date.now() + 300_000 });
  const { uploads } = services(t, [saved]);
  assert.equal((await uploadRemotionVideo(request({ upload: true }), saved.code)).status, 200);
  assert.equal((await uploadRemotionVideo(request({ upload: true }), saved.code)).status, 200);
  assert.equal(uploads.length, 1);
  assert.equal((await uploadRemotionVideo(request({ upload: true, lease: bookId }), saved.code)).status, 409);
  const edition = (await (await readBookEdition(bookId)).json()).visit;
  assert.deepEqual(Object.values(edition.videoSections), ["窓を開いた。", "手紙を読んだ。", "父の字だと気づいた。", "返事を書いた。"]);
  assert.ok(!JSON.stringify(edition).includes(saved.code));
});

test("worker mutation endpoints reject unauthenticated callers before accessing storage", async (t) => {
  t.mock.method(globalThis, "fetch", async () => assert.fail("Unauthenticated calls must not access data"));
  for (const operation of [claimRemotionJob, failRemotionJob, heartbeatRemotionJob, uploadRemotionVideo]) {
    assert.equal((await operation(request({ authorized: false }), "AB23456789")).status, 401);
  }
});

test("overlapping retries of the same upload both return the single committed video", async (t) => {
  const saved = row({ status: "rendering", jobId, leaseId, attempt: 1, leaseUntil: Date.now() + 300_000 });
  const { writes } = services(t, [saved]);
  const results = await Promise.all([
    uploadRemotionVideo(request({ upload: true }), saved.code),
    uploadRemotionVideo(request({ upload: true }), saved.code),
  ]);
  assert.deepEqual(results.map((response) => response.status), [200, 200]);
  assert.equal(writes.length, 1);
  assert.equal(JSON.parse(saved.final_story).remotionVideo.status, "completed");
});
