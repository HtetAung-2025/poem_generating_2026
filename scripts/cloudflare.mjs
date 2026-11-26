import { spawnSync } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { configureToolEnvironment } from "./tool-environment.mjs";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));

export async function assertProductionBuild(root = projectRoot) {
  const configPath = path.join(root, "dist/server/wrangler.json");
  const config = JSON.parse(await readFile(configPath, "utf8").catch(() => {
    throw new Error("Run npm run build:cloudflare before deploying.");
  }));
  if (config.name !== "novel-for-mac" || config.main !== "index.js" ||
      config.d1_databases?.some((binding) => binding.database_id === "00000000-0000-4000-8000-000000000000") ||
      config.r2_buckets?.some((binding) => binding.bucket_name === "site-creator-r2") ||
      config.services?.some((binding) => binding.binding === "CONNECTORS")) {
    throw new Error("This is a local or preview build. Run npm run build:cloudflare before deploying.");
  }
  if (!config.assets?.directory) throw new Error("The production build is missing its website assets.");
  await access(path.resolve(path.dirname(configPath), config.main));
  await access(path.resolve(path.dirname(configPath), config.assets.directory));
  return configPath;
}

export function deploymentArguments(configPath, dryRun = false, root = projectRoot) {
  return [
    "deploy", "--config", configPath,
    ...(dryRun ? ["--dry-run", "--outdir", path.join(root, ".sites-runtime/cloudflare-dry-run")] : []),
  ];
}

function run(script, args, environment = process.env) {
  const result = spawnSync(process.execPath, [path.join(projectRoot, script), ...args], {
    cwd: projectRoot, env: environment, stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  configureToolEnvironment(projectRoot);
  const mode = process.argv[2];
  if (mode === "build") {
    run("scripts/run-framework.mjs", ["build"], { ...process.env, NOVEL_DEPLOY_TARGET: "cloudflare" });
    await assertProductionBuild();
    console.log("Cloudflare production build ready: novel-for-mac (Supabase storage).");
  } else if (mode === "deploy" || mode === "dry-run") {
    const configPath = await assertProductionBuild();
    run("node_modules/wrangler/bin/wrangler.js", deploymentArguments(configPath, mode === "dry-run"));
  } else {
    throw new Error("Expected build, deploy, or dry-run.");
  }
}
