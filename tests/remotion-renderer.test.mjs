import assert from "node:assert/strict";
import { access, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  checkRenderSpace, createRenderResources, createStoryRenderer, UploadError, uploadWithRetry,
} from "../scripts/remotion-renderer.mjs";

test("the disk guard checks the project and temporary disks before allowing a render", async () => {
  const directories = [];
  const result = await checkRenderSpace("/project", async (directory) => {
    directories.push(directory);
    return { bavail: directory === "/project" ? 3 * 1024 ** 2 : 100, bsize: 1024 };
  });
  assert.deepEqual(directories, ["/project", tmpdir()]);
  assert.equal(result.available, false);
  assert.equal(result.freeBytes, 100 * 1024);
  assert.equal((await checkRenderSpace("/project", async () => ({ bavail: 3 * 1024 ** 2, bsize: 1024 }))).available, true);
});

async function fakeRenderer(t) {
  const root = await mkdtemp(path.join(tmpdir(), "novel-renderer-test-"));
  const calls = { bundles: 0, browsers: 0, closes: 0, renders: [], selections: [] };
  let fail = false;
  const resources = createRenderResources(root, async () => ({
    async bundle(options) { calls.bundles++; return options.outDir; },
    async openBrowser() { calls.browsers++; return { async close() { calls.closes++; } }; },
    async selectComposition(options) { calls.selections.push(options); return { id: options.id, props: options.inputProps }; },
    async renderMedia(options) {
      calls.renders.push(options);
      if (fail) { fail = false; throw new Error("browser disconnected"); }
    },
  }));
  const renderer = createStoryRenderer(resources, 2);
  t.after(async () => { await renderer.close(); await resources.close(); await rm(root, { recursive: true, force: true }); });
  return { root, calls, resources, renderer, failNext: () => { fail = true; } };
}

test("warm rendering shares setup but keeps each visitor's props and output independent", async (t) => {
  const { renderer, calls, root, resources } = await fakeRenderer(t);
  await renderer.prepare();
  const visitors = [{ novelTitle: "雨の約束", novelText: "雨の物語。" }, { novelTitle: "窓の向こう", novelText: "窓の物語。" }];
  for (let index = 0; index < visitors.length; index++) {
    await renderer.render(visitors[index], path.join(root, `visitor-${index}.mp4`));
  }
  assert.equal(calls.bundles, 1);
  assert.equal(calls.browsers, 1);
  assert.deepEqual(calls.renders.map((call) => call.inputProps.storyData), visitors);
  assert.notEqual(calls.renders[0].outputLocation, calls.renders[1].outputLocation);
  assert.equal(calls.renders[0].puppeteerInstance, calls.renders[1].puppeteerInstance);
  assert.equal(calls.renders[0].concurrency, 2);
  await renderer.close();
  await resources.close();
  assert.equal(calls.closes, 1);
  assert.deepEqual(await readdir(path.join(root, ".sites-runtime")), []);
});

test("a browser failure is replaced for the next attempt while the bundle is reused", async (t) => {
  const { renderer, calls, failNext, root } = await fakeRenderer(t);
  failNext();
  await assert.rejects(() => renderer.render({ novelText: "物語。" }, path.join(root, "first.mp4")), /disconnected/);
  await renderer.render({ novelText: "次の物語。" }, path.join(root, "second.mp4"));
  assert.equal(calls.bundles, 1);
  assert.equal(calls.browsers, 2);
  assert.equal(calls.closes, 1);
});

test("a failed bundle can be rebuilt without leaving its temporary directory", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "novel-bundle-test-"));
  let attempts = 0;
  const resources = createRenderResources(root, async () => ({
    async bundle({ outDir }) { if (++attempts === 1) throw new Error("temporary failure"); return outDir; },
  }));
  t.after(async () => { await resources.close(); await rm(root, { recursive: true, force: true }); });
  await assert.rejects(() => resources.getBundle(), /temporary failure/);
  assert.deepEqual(await readdir(path.join(root, ".sites-runtime")), []);
  const bundle = await resources.getBundle();
  await access(bundle);
  assert.equal(attempts, 2);
});

test("network and temporary upload failures retry the same upload with bounded backoff", async () => {
  let attempts = 0;
  const waits = [];
  const result = await uploadWithRetry(async () => {
    attempts++;
    if (attempts === 1) throw new TypeError("connection lost");
    if (attempts === 2) return Response.json({ error: "try later" }, { status: 503 });
    return Response.json({ visit: { remotionVideoStatus: "completed" } });
  }, async (ms) => { waits.push(ms); });
  assert.equal(result.visit.remotionVideoStatus, "completed");
  assert.equal(attempts, 3);
  assert.deepEqual(waits, [1000, 3000]);
  attempts = 0;
  await assert.rejects(() => uploadWithRetry(async () => {
    attempts++; return Response.json({ error: "unauthorized" }, { status: 401 });
  }, async () => assert.fail("Permanent errors must not loop")), (error) => error instanceof UploadError && !error.retryable);
  assert.equal(attempts, 1);
  attempts = 0;
  await assert.rejects(() => uploadWithRetry(async () => {
    attempts++; throw new Error("offline");
  }, async () => {}), /offline/);
  assert.equal(attempts, 4);
});
