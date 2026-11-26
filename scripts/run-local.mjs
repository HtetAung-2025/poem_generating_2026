import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));

export function localProcessPlan(mode, args = [], environment = process.env) {
  if (mode !== "start" && mode !== "dev") throw new Error("Expected start or dev.");
  let port = mode === "dev" ? 5173 : 8787;
  const remaining = [];
  for (let index = 0; index < args.length; index++) {
    if (args[index] === "--port" || args[index] === "-p") port = Number(args[++index]);
    else if (args[index].startsWith("--port=")) port = Number(args[index].slice(7));
    else remaining.push(args[index]);
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid app port.");
  const server = mode === "dev"
    ? ["scripts/run-framework.mjs", "dev", ...remaining, "--port", String(port)]
    : ["--import", "./scripts/sites-env.mjs", "./node_modules/wrangler/bin/wrangler.js",
      "dev", "--config", "wrangler.local.json", "--local", "--persist-to", ".wrangler/state",
      "--ip", "127.0.0.1", "--inspector-port", "0", ...remaining, "--port", String(port)];
  return {
    server,
    worker: ["--import", "./scripts/sites-env.mjs", "scripts/remotion-worker.mjs"],
    // The renderer must use this server, including when npm run dev uses port 5173.
    workerEnvironment: { ...environment, NOVEL_API_URL: `http://127.0.0.1:${port}` },
  };
}

export function startLocalProcesses(plan, {
  spawnProcess = spawn,
  killGroup = (pid, signal) => process.kill(-pid, signal),
  onError = console.error,
  scheduleRestart = setTimeout,
  cancelRestart = clearTimeout,
} = {}) {
  const children = new Set();
  const completions = new Set();
  let stopping = false;
  let restartTimer;
  let restarts = 0;
  let finish;
  const done = new Promise((resolve) => { finish = resolve; });

  function signalChild(child, signal) {
    if (!child.pid) return;
    try {
      if (process.platform === "win32") child.kill(signal);
      else killGroup(child.pid, signal);
    } catch (error) {
      if (error.code !== "ESRCH") onError(error.message);
    }
  }

  async function stop(code = 0) {
    if (stopping) return done;
    stopping = true;
    if (restartTimer) cancelRestart(restartTimer);
    for (const child of children) signalChild(child, "SIGTERM");
    const forceStop = setTimeout(() => {
      for (const child of children) signalChild(child, "SIGKILL");
    }, 5_000);
    forceStop.unref();
    await Promise.all(completions);
    clearTimeout(forceStop);
    finish(code);
    return done;
  }

  function restartWorker() {
    if (stopping || restartTimer) return;
    const milliseconds = Math.min(30_000, 1_000 * 2 ** Math.min(restarts++, 5));
    onError(`Remotion worker will restart in ${milliseconds / 1000}s. The website remains available.`);
    restartTimer = scheduleRestart(() => {
      restartTimer = undefined;
      if (!stopping) launch("Remotion worker", plan.worker, plan.workerEnvironment);
    }, milliseconds);
  }

  function launch(name, args, environment) {
    if (stopping) return;
    let child;
    try { child = spawnProcess(process.execPath, args, {
      cwd: projectRoot,
      env: environment,
      // Detached process groups cannot read the foreground terminal. Ctrl-C is
      // handled by this supervisor and forwarded to both complete process trees.
      stdio: ["ignore", "inherit", "inherit"],
      detached: process.platform !== "win32",
    }); } catch (error) {
      onError(`Could not start ${name}: ${error.message}`);
      if (name === "Remotion worker") restartWorker();
      else void stop(1);
      return;
    }
    children.add(child);
    let complete;
    const completion = new Promise((resolve) => { complete = resolve; });
    completions.add(completion);
    let ended = false;
    function childEnded(code) {
      if (ended) return;
      ended = true;
      children.delete(child);
      completions.delete(completion);
      complete();
      if (stopping) return;
      if (name === "Remotion worker") {
        // Also stop any orphaned Chromium children from this worker group.
        signalChild(child, "SIGTERM");
        restartWorker();
      } else {
        onError(`${name} stopped. Restart the app to start the website and video renderer.`);
        void stop(code || 1);
      }
    }
    child.once("close", childEnded);
    child.once("error", (error) => {
      onError(`Could not start ${name}: ${error.message}`);
      childEnded(1);
    });
  }

  try {
    launch("Website", plan.server, process.env);
    launch("Remotion worker", plan.worker, plan.workerEnvironment);
  } catch (error) {
    onError(error.message);
    void stop(1);
  }
  return { done, stop };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const plan = localProcessPlan(process.argv[2], process.argv.slice(3));
  console.log(`Starting the website and Remotion renderer at ${plan.workerEnvironment.NOVEL_API_URL}.`);
  const app = startLocalProcesses(plan);
  const interrupt = () => { void app.stop(0); };
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", interrupt);
  process.exitCode = await app.done;
  process.removeListener("SIGINT", interrupt);
  process.removeListener("SIGTERM", interrupt);
}
