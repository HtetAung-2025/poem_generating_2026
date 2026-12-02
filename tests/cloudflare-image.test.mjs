import assert from "node:assert/strict";
import test from "node:test";
import { CloudflareImageError, generateNovelImage } from "../lib/cloudflare-image.mjs";
import { buildIllustrationPrompt } from "../lib/illustration-prompt.mjs";

const ACCOUNT_ID = "0123456789abcdef0123456789abcdef";
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0x00]);

test("Cloudflare image requests use the official FLUX endpoint and keep credentials server-side", async () => {
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, init) => {
    captured = { url: String(url), init };
    return Response.json({ result: { image: Buffer.from(JPEG).toString("base64") } });
  };
  try {
    const image = await generateNovelImage(ACCOUNT_ID, "server-token", "an anonymous story");
    assert.equal(captured.url,
      "https://api.cloudflare.com/client/v4/accounts/0123456789abcdef0123456789abcdef/ai/run/@cf/black-forest-labs/flux-1-schnell");
    assert.equal(new Headers(captured.init.headers).get("authorization"), "Bearer server-token");
    assert.deepEqual(JSON.parse(captured.init.body), { prompt: "an anonymous story", steps: 4 });
    assert.deepEqual(image, JPEG);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Cloudflare HTTP failures preserve status without exposing response bodies", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("private provider details", { status: 429 });
  try {
    await assert.rejects(generateNovelImage(ACCOUNT_ID, "server-token", "a story"),
      (error) => error instanceof CloudflareImageError && error.status === 429 &&
        !error.message.includes("private provider details"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("invalid account IDs and non-JPEG provider responses are rejected", async () => {
  await assert.rejects(generateNovelImage("bad-id", "server-token", "a story"), /Invalid Cloudflare account ID/);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ result: { image: Buffer.from("not jpeg").toString("base64") } });
  try {
    await assert.rejects(generateNovelImage(ACCOUNT_ID, "server-token", "a story"),
      (error) => error instanceof CloudflareImageError && error.status === 502);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("illustration prompts use visitor traits but remove visitor and student names", () => {
  const prompt = buildIllustrationPrompt({
    body: "Hana meets K01 and opens the door with Aoi.",
    selections: { motivation: "curiosity", interest: "unknown", action: "observe", quality: "ideas" },
    visitorName: "Hana",
    studentNames: ["Aoi"],
    sceneLines: ["Hana follows the lights.", "Aoi finds the door."]
  });
  assert.match(prompt, /Do not classify the story into a genre/u);
  assert.match(prompt, /characters' interaction/u);
  assert.match(prompt, /好奇心/);
  assert.match(prompt, /未知のこと/);
  assert.doesNotMatch(prompt, /Hana|Aoi|K01/);
});

test("cover artwork excludes title lettering and keeps its no-text rules when context is long", () => {
  const prompt = buildIllustrationPrompt({
    title: "TITLE-THAT-MUST-BE-TYPESET-BY-THE-APP",
    body: "主人公は説明文の誤りに気づき、作者に確認した。".repeat(100), selections: {},
    visitorName: "主人公", studentNames: [], sceneLines: ["削除された名前の理由を探る。".repeat(500)],
  });
  assert.ok(prompt.length <= 2048);
  assert.ok(prompt.startsWith("Create one full-bleed anime scene illustration."));
  assert.match(prompt, /Absolutely no writing/u);
  assert.match(prompt, /no Japanese kanji, kana, Chinese characters/u);
  assert.match(prompt, /Books and signs must be blank and unlettered/u);
  assert.match(prompt, /real Japanese font/u);
  assert.doesNotMatch(prompt, /TITLE-THAT-MUST-BE-TYPESET-BY-THE-APP/u);
  assert.doesNotMatch(prompt, /光|山|海|夜|星|風/u);
});
