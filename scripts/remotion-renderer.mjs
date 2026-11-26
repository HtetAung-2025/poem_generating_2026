import { mkdir, mkdtemp, rm, statfs } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const MIN_FREE_BYTES = 2 * 1024 ** 3;

export async function checkRenderSpace(projectRoot, readStats = statfs) {
  const disks = await Promise.all([projectRoot, tmpdir()].map((directory) => readStats(directory)));
  const freeBytes = Math.min(...disks.map((disk) => Number(disk.bavail) * Number(disk.bsize)));
  return { available: freeBytes >= MIN_FREE_BYTES, freeBytes, requiredBytes: MIN_FREE_BYTES };
}

async function loadRuntime() {
  const [bundler, renderer] = await Promise.all([import("@remotion/bundler"), import("@remotion/renderer")]);
  return { bundle: bundler.bundle, ...renderer };
}

// One bundle is shared by the worker pool. It contains code and static artwork,
// never a visitor's props. Each render always receives its own fresh inputProps.
export function createRenderResources(projectRoot, runtimeLoader = loadRuntime) {
  let runtime;
  let bundle;
  let bundleDirectory;
  const getRuntime = () => runtime ??= runtimeLoader();
  return {
    getRuntime,
    getBundle() {
      return bundle ??= (async () => {
        const runtimeApi = await getRuntime();
        const root = path.join(projectRoot, ".sites-runtime");
        await mkdir(root, { recursive: true });
        bundleDirectory = await mkdtemp(path.join(root, "remotion-bundle-"));
        return runtimeApi.bundle({
          entryPoint: path.join(projectRoot, "remotion", "index.ts"),
          rootDir: projectRoot,
          outDir: bundleDirectory,
          publicDir: path.join(projectRoot, "public"),
          // The process reuses this bundle, so a persistent Webpack disk cache
          // adds disk use without helping subsequent visitors.
          enableCaching: false,
          symlinkPublicDir: true,
        });
      })().catch(async (error) => {
        if (bundleDirectory) await rm(bundleDirectory, { recursive: true, force: true });
        bundleDirectory = undefined;
        bundle = undefined;
        throw error;
      });
    },
    async close() {
      await bundle?.catch(() => {});
      if (bundleDirectory) await rm(bundleDirectory, { recursive: true, force: true });
      bundleDirectory = undefined;
      bundle = undefined;
    },
  };
}

export function createStoryRenderer(resources, concurrency) {
  let browser;
  function getBrowser() {
    return browser ??= resources.getRuntime()
      .then((runtime) => runtime.openBrowser("chrome", { logLevel: "error" }))
      .catch((error) => { browser = undefined; throw error; });
  }
  async function close() {
    const current = browser;
    browser = undefined;
    const instance = await current?.catch(() => null);
    if (instance) await instance.close({ silent: true }).catch(() => {});
  }
  return {
    async prepare() { await Promise.all([resources.getBundle(), getBrowser()]); },
    async render(storyData, outputPath, { onProgress, frameRange } = {}) {
      const [runtime, serveUrl, puppeteerInstance] = await Promise.all([
        resources.getRuntime(), resources.getBundle(), getBrowser(),
      ]);
      const inputProps = { storyData };
      try {
        const composition = await runtime.selectComposition({
          serveUrl, puppeteerInstance, inputProps, id: "VisitorStory", logLevel: "error",
        });
        await runtime.renderMedia({
          serveUrl, puppeteerInstance, inputProps, composition,
          outputLocation: outputPath, codec: "h264", overwrite: true,
          concurrency, x264Preset: "veryfast", imageFormat: "jpeg",
          logLevel: "error", ...(onProgress ? { onProgress } : {}), ...(frameRange ? { frameRange } : {}),
        });
      } catch (error) {
        // A crashed browser is replaced before the next queued visitor.
        await close();
        throw error;
      }
    },
    close,
  };
}

export class UploadError extends Error {
  constructor(message, retryable) {
    super(message);
    this.retryable = retryable;
  }
}

export async function uploadWithRetry(send, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await send();
      const result = await response.json().catch(() => null);
      if (response.ok && result?.visit?.remotionVideoStatus === "completed") return result;
      const retryable = response.status === 408 || response.status === 429 || response.status >= 500;
      throw new UploadError(result?.error ?? `Could not save the MP4 (HTTP ${response.status}).`, retryable);
    } catch (error) {
      if (error instanceof UploadError && !error.retryable) throw error;
      if (attempt === 3) throw error;
      await wait([1000, 3000, 8000][attempt]);
    }
  }
}
