import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { localProcessPlan, startLocalProcesses } from "../scripts/run-local.mjs";
import {
  boundedInteger, defaultRenderConcurrency, readWorkerEnvironment,
} from "../scripts/remotion-settings.mjs";

test("both local entry points start a renderer connected to their own server", () => {
  for (const [mode, port] of [["start", 8787], ["dev", 5173]]) {
    const plan = localProcessPlan(mode, [], { NOVEL_API_URL: "https://example.invalid" });
    assert.equal(plan.workerEnvironment.NOVEL_API_URL, `http://127.0.0.1:${port}`);
    assert.ok(plan.worker.includes("scripts/remotion-worker.mjs"));
    assert.deepEqual(plan.server.slice(-2), ["--port", String(port)]);
  }
});

test("custom ports stay synchronized and invalid ports are rejected", () => {
  for (const flags of [["--port", "9000"], ["--port=9000"], ["-p", "9000"]]) {
    const plan = localProcessPlan("dev", flags, {});
    assert.equal(plan.workerEnvironment.NOVEL_API_URL, "http://127.0.0.1:9000");
    assert.deepEqual(plan.server.slice(-2), ["--port", "9000"]);
  }
  assert.throws(() => localProcessPlan("start", ["--port"]), /Invalid app port/);
  assert.throws(() => localProcessPlan("start", ["--port=65536"]), /Invalid app port/);
});

function fakeProcesses() {
  const children = [];
  const signals = [];
  const errors = [];
  const restarts = [];
  const app = startLocalProcesses(localProcessPlan("start", [], {}), {
    spawnProcess(_command, args, options) {
      const child = new EventEmitter();
      child.pid = 1000 + children.length;
      child.args = args;
      child.options = options;
      children.push(child);
      return child;
    },
    killGroup(pid, signal) {
      signals.push([pid, signal]);
      queueMicrotask(() => children.find((child) => child.pid === pid).emit("close", null));
    },
    onError(message) { errors.push(message); },
    scheduleRestart(callback, milliseconds) {
      const task = { callback, milliseconds, cancelled: false };
      restarts.push(task);
      return task;
    },
    cancelRestart(task) { task.cancelled = true; },
  });
  return { app, children, signals, errors, restarts };
}

test("stopping the launcher shuts down both process groups exactly once", async () => {
  const { app, children, signals, errors } = fakeProcesses();
  assert.equal(children.length, 2);
  assert.deepEqual(children[0].options.stdio, ["ignore", "inherit", "inherit"]);
  assert.equal(children[1].options.env.NOVEL_API_URL, "http://127.0.0.1:8787");
  await Promise.all([app.stop(), app.stop()]);
  assert.equal(await app.done, 0);
  assert.deepEqual(signals, [[1000, "SIGTERM"], [1001, "SIGTERM"]]);
  assert.deepEqual(errors, []);
});

test("a renderer failure restarts its process while the website stays available", async () => {
  const { app, children, signals, errors, restarts } = fakeProcesses();
  children[1].emit("close", 2);
  assert.deepEqual(signals, [[1001, "SIGTERM"]]);
  assert.equal(restarts[0].milliseconds, 1000);
  assert.match(errors[0], /website remains available/);
  restarts[0].callback();
  assert.equal(children.length, 3);
  assert.ok(children[2].args.includes("scripts/remotion-worker.mjs"));
  await app.stop();
  assert.equal(await app.done, 0);
  assert.deepEqual(signals.slice(1), [[1000, "SIGTERM"], [1002, "SIGTERM"]]);
});

test("a server failure also stops its renderer", async () => {
  const { app, children, signals } = fakeProcesses();
  children[0].emit("close", 1);
  assert.equal(await app.done, 1);
  assert.deepEqual(signals, [[1001, "SIGTERM"]]);
});

test("a failed worker launch schedules recovery and shutdown cancels the restart", async () => {
  const { app, children, errors, restarts } = fakeProcesses();
  children[1].emit("error", new Error("renderer missing"));
  assert.match(errors[0], /Could not start Remotion worker: renderer missing/);
  assert.equal(restarts.length, 1);
  await app.stop();
  assert.equal(await app.done, 0);
  assert.equal(restarts[0].cancelled, true);
  restarts[0].callback();
  assert.equal(children.length, 2);
});

test("repeated worker crashes back off rather than spawning a tight crash loop", async () => {
  const { app, children, restarts } = fakeProcesses();
  for (let index = 0; index < 8; index++) {
    children.at(-1).emit("close", 1);
    assert.ok(restarts[index].milliseconds >= 1000 && restarts[index].milliseconds <= 30000);
    restarts[index].callback();
  }
  assert.deepEqual(restarts.slice(0, 3).map((task) => task.milliseconds), [1000, 2000, 4000]);
  assert.equal(restarts.at(-1).milliseconds, 30000);
  await app.stop();
});

test("automatic render concurrency shares CPU capacity between workers and stays bounded", () => {
  assert.equal(defaultRenderConcurrency(1, 8), 4);
  assert.equal(defaultRenderConcurrency(2, 8), 4);
  assert.equal(defaultRenderConcurrency(4, 8), 2);
  assert.equal(defaultRenderConcurrency(1, 2), 2);
  assert.equal(defaultRenderConcurrency(4, 2), 1);
  assert.equal(boundedInteger(undefined, 2, 4, "--workers"), 2);
  for (const value of ["abc", "NaN", "0", "1.5", "5"]) {
    assert.throws(() => boundedInteger(value, 1, 4, "--workers"), /must be an integer/);
  }
});

test("local renderer credentials match .dev.vars and explicit environment takes precedence", (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), "novel-worker-settings-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const root = pathToFileURL(`${directory}${path.sep}`);
  assert.deepEqual(readWorkerEnvironment(root, {}), {
    apiUrl: "http://127.0.0.1:8787", secret: undefined,
  });
  writeFileSync(path.join(directory, ".dev.vars"),
    'REMOTION_WORKER_SECRET="test-only-secret"\nNOVEL_API_URL=http://127.0.0.1:9000\n');
  assert.deepEqual(readWorkerEnvironment(root, {}), {
    apiUrl: "http://127.0.0.1:9000", secret: "test-only-secret",
  });
  assert.deepEqual(readWorkerEnvironment(root, {
    NOVEL_API_URL: "http://127.0.0.1:5173", REMOTION_WORKER_SECRET: "explicit-test-secret",
  }), {
    apiUrl: "http://127.0.0.1:5173", secret: "explicit-test-secret",
  });
});
