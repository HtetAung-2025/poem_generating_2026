import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { localProcessPlan, startLocalProcesses } from "../scripts/run-local.mjs";

test("local startup plans only the website and validates ports", () => {
  for (const [mode, port] of [["start", 8787], ["dev", 5173]]) {
    const plan = localProcessPlan(mode);
    assert.equal(plan.port, port);
    assert.deepEqual(plan.server.slice(-2), ["--port", String(port)]);
    assert.equal("worker" in plan, false);
  }
  assert.equal(localProcessPlan("dev", ["--port=9000"]).port, 9000);
  assert.throws(() => localProcessPlan("start", ["--port"]), /Invalid app port/);
});

test("stopping the launcher stops its one website process", async () => {
  const children = [];
  const signals = [];
  const app = startLocalProcesses(localProcessPlan("start"), {
    spawnProcess() {
      const child = new EventEmitter();
      child.pid = 1234;
      children.push(child);
      return child;
    },
    killGroup(pid, signal) {
      signals.push([pid, signal]);
      queueMicrotask(() => children[0].emit("close", null));
    },
  });
  assert.equal(children.length, 1);
  await app.stop();
  assert.deepEqual(signals, [[1234, "SIGTERM"]]);
  assert.equal(await app.done, 0);
});
