import { availableParallelism } from "node:os";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

export function boundedInteger(value, fallback, maximum, flag) {
  const number = value === undefined ? fallback : Number(value);
  if (!Number.isInteger(number) || number < 1 || number > maximum) {
    throw new Error(`${flag} must be an integer from 1 to ${maximum}.`);
  }
  return number;
}

export function defaultRenderConcurrency(workers, cpus = availableParallelism()) {
  return Math.max(1, Math.min(4, Math.floor(cpus / workers)));
}

export function readWorkerEnvironment(projectRoot, environment = process.env) {
  let local = {};
  try {
    local = parseEnv(readFileSync(new URL(".dev.vars", projectRoot), "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  return {
    apiUrl: environment.NOVEL_API_URL ?? local.NOVEL_API_URL ?? "http://127.0.0.1:8787",
    secret: environment.REMOTION_WORKER_SECRET ?? local.REMOTION_WORKER_SECRET,
  };
}
