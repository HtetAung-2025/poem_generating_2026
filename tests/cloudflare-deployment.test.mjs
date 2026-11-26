import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { assertProductionBuild, deploymentArguments } from "../scripts/cloudflare.mjs";

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), "novel-cloudflare-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const server = path.join(root, "dist/server");
  await mkdir(server, { recursive: true });
  await mkdir(path.join(root, "dist/client"));
  await writeFile(path.join(server, "index.js"), "export default {};");
  const configPath = path.join(server, "wrangler.json");
  const config = { name: "novel-for-mac", main: "index.js", assets: { directory: "../client" } };
  return { root, configPath, config, save: (value) => writeFile(configPath, JSON.stringify(value)) };
}

test("production deployment requires a built Worker and its website assets", async (t) => {
  const { root, config, configPath, save } = await fixture(t);
  await assert.rejects(() => assertProductionBuild(root), /build:cloudflare/);
  await save(config);
  assert.equal(await assertProductionBuild(root), configPath);
  await rm(path.join(root, "dist/client"), { recursive: true });
  await assert.rejects(() => assertProductionBuild(root));
});

test("deployment refuses local names, preview bindings, and placeholder resources", async (t) => {
  const { root, config, save } = await fixture(t);
  for (const invalid of [
    { ...config, name: "novel-local" },
    { ...config, d1_databases: [{ database_id: "00000000-0000-4000-8000-000000000000" }] },
    { ...config, r2_buckets: [{ bucket_name: "site-creator-r2" }] },
    { ...config, services: [{ binding: "CONNECTORS" }] },
  ]) {
    await save(invalid);
    await assert.rejects(() => assertProductionBuild(root), /local or preview build/);
  }
});

test("the dry-run command packages the verified build without publishing", () => {
  assert.deepEqual(deploymentArguments("/project/dist/server/wrangler.json", true, "/project"), [
    "deploy", "--config", "/project/dist/server/wrangler.json", "--dry-run", "--outdir", "/project/.sites-runtime/cloudflare-dry-run",
  ]);
});

test("required native install scripts have approvals pinned to their locked versions", async () => {
  const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  const lock = JSON.parse(await readFile(new URL("../package-lock.json", import.meta.url), "utf8"));
  for (const [location, entry] of Object.entries(lock.packages)) {
    if (!entry.hasInstallScript || entry.optional) continue;
    const name = location.split("node_modules/").at(-1);
    assert.equal(pkg.allowScripts[`${name}@${entry.version}`], true, `${name}@${entry.version} requires review before its install script can run`);
  }
});
