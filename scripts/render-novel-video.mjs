import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractStoryVideoSections } from "../lib/story-video.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const options = new Map();
for (let index = 0; index < args.length; index += 1) {
  const [key, inlineValue] = args[index].split("=", 2);
  if (!key.startsWith("--")) continue;
  const value = inlineValue ?? args[index + 1];
  if (!inlineValue && value && !value.startsWith("--")) index += 1;
  if (value) options.set(key, value);
}

const bookId = options.get("--book-id");
const apiOrigin = new URL(process.env.NOVEL_API_URL ?? "http://127.0.0.1:8787").origin;

function fail(message) {
  throw new Error(message);
}

async function loadNovel() {
  if (!bookId) fail("Usage: npm run remotion:render:novel -- --book-id <saved-book-id>");
  const inputUrl = new URL(`/api/books/${encodeURIComponent(bookId)}/remotion`, apiOrigin);
  const response = await fetch(inputUrl, { cache: "no-store" });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.novel) {
    fail(data?.error ?? `Could not load the saved novel (HTTP ${response.status}).`);
  }

  const story = data.novel;
  const props = {
    title: typeof story.title === "string" ? story.title : "",
    sections: extractStoryVideoSections({
      story,
      original: data.original,
      encounters: Array.isArray(data.encounters) ? data.encounters : [],
    }),
    coverUrl: null,
  };
  const imagePath = typeof data.coverUrl === "string" ? data.coverUrl : null;

  if (imagePath) {
    const coverUrl = new URL(imagePath, apiOrigin).toString();
    try {
      const coverResponse = await fetch(coverUrl, { method: "HEAD", cache: "no-store" });
      if (coverResponse.ok && coverResponse.headers.get("content-type")?.startsWith("image/")) {
        props.coverUrl = coverUrl;
      } else {
        console.warn(`Saved cover is unavailable (HTTP ${coverResponse.status}); rendering without it.`);
      }
    } catch {
      console.warn("Could not verify the saved cover; rendering without it.");
    }
  } else {
    console.warn("This novel has no generated cover; rendering with the cinematic background only.");
  }

  return props;
}

async function render(props) {
  const outputPath = path.resolve(
    projectRoot,
    options.get("--output") ?? `outputs/remotion-novel-${bookId.slice(0, 8)}.mp4`,
  );
  await mkdir(path.dirname(outputPath), { recursive: true });

  const cliPath = path.join(projectRoot, "node_modules", ".bin", "remotion");
  const renderArgs = [
    "render",
    "remotion/index.ts",
    "NovelStory",
    outputPath,
    "--codec=h264",
    "--overwrite",
    `--props=${JSON.stringify(props)}`,
  ];

  await new Promise((resolve, reject) => {
    const child = spawn(cliPath, renderArgs, { cwd: projectRoot, stdio: "inherit" });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Remotion render failed with exit code ${code}.`));
    });
  });

  console.log(`Rendered "${props.title || "untitled novel"}" to ${outputPath}`);
}

try {
  const props = await loadNovel();
  console.log(`Loaded saved novel "${props.title || "untitled novel"}" (${bookId}).`);
  await render(props);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
