import assert from "node:assert/strict";
import test from "node:test";
import { GeminiStoryError, generateFlower, generateGeminiPoemTitle, generateGeminiStory, generateHanakotaba } from "../lib/gemini-story.mjs";
import { backfillFlowers } from "../lib/flower-backfill.mjs";

const phrases = { visitorHanakotaba: "風を受けて歩いてゆく", studentHanakotaba: "光を見つけて笑い合う" };
const selections = { motivation: "inquiry", interest: "story", action: "observant", quality: "insight" };

function mockGemini(t, result, checkRequest = () => {}) {
  t.mock.method(globalThis, "fetch", async (url, init) => {
    checkRequest(new URL(url), JSON.parse(init.body), init.headers);
    return Response.json({ candidates: [{ content: { parts: [
      { thought: true, text: "This is not part of the story." },
      { text: JSON.stringify(result) }
    ] } }] });
  });
}

test("Gemini story generation requires a server API key", async () => {
  await assert.rejects(
    () => generateGeminiStory({
      apiKey: "",
      stage: "poem",
      visitorName: "主人公",
      selections: {}
    }),
    (error) => error instanceof GeminiStoryError && error.status === 503
  );
});

test("poem generation uses an anonymized story and preserves short lines", async (t) => {
  const poem = "小さな約束を手のひらに\n今日の続きを歩いてゆく\n明日の椅子をひとつ置こう";
  mockGemini(t, { title: "明日の椅子", lines: poem.split("\n") }, (_url, request) => {
    const prompt = request.contents[0].parts[0].text;
    assert.match(prompt, /オリジナルの日本語の短い詩/u);
    assert.match(prompt, /散文や小説の段落ではなく/u);
    assert.doesNotMatch(prompt, /遥|三浦\s*灯/u);
    assert.match(prompt, /既存の歌詞/u);
    assert.equal(request.generationConfig.responseSchema.properties.lines.type, "ARRAY");
    assert.ok(!("temperature" in request.generationConfig));
    assert.ok(!("topP" in request.generationConfig));
  });
  const result = await generateGeminiStory({
    apiKey: "test-key", stage: "poem", visitorName: "遥", student: { name: "三浦 灯" },
    memory: "遥は三浦灯と椅子を並べた。", ...phrases
  });
  assert.equal(result.text, poem);
  assert.equal(result.title, "明日の椅子");
});

test("poem generation uses the supplied memory and student traits again when retrying", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    calls++;
    const prompt = JSON.parse(init.body).contents[0].parts[0].text;
    assert.match(prompt, /自転車で友達と帰った/u);
    assert.match(prompt, /思い出にある言葉や情景/u);
    assert.match(prompt, /来場者の花言葉: 風を受けて歩いてゆく/u);
    assert.match(prompt, /学生の花言葉: 光を見つけて笑い合う/u);
    assert.doesNotMatch(prompt, /三浦\s*灯/u);
    const lines = calls === 1 ? ["帰り道を歩いた。"] : ["自転車を押して", "友達と帰った", "同じ道をゆく"];
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ title: "帰り道", lines }) }] } }] });
  });
  const result = await generateGeminiStory({
    apiKey: "test-key", stage: "poem", memory: "自転車で友達と帰った",
    student: { name: "三浦 灯" }, ...phrases
  });
  assert.equal(calls, 2);
  assert.equal(result.text, "自転車を押して\n友達と帰った\n同じ道をゆく");
});

test("poem generation retries a line longer than 30 characters", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    const lines = calls === 1 ? ["あ".repeat(31), "今日のこと", "明日のこと"] :
      ["小さな約束を手のひらに", "今日の続きを歩いてゆく", "明日の椅子をひとつ置こう"];
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ title: "明日の椅子", lines }) }] } }] });
  });
  const result = await generateGeminiStory({ apiKey: "test-key", stage: "poem", ...phrases });
  assert.equal(calls, 2);
  assert.equal(result.text.split("\n").length, 3);
});

test("poem generation rejects embedded newlines and too many lines", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    const lines = calls++ === 0 ? ["一行目\n二行目", "三行目", "四行目"] : Array(7).fill("短い行");
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ title: "明日の椅子", lines }) }] } }] });
  });

  await assert.rejects(
    generateGeminiStory({ apiKey: "test-key", stage: "poem", ...phrases }),
    (error) => error instanceof GeminiStoryError && error.status === 502
  );
  assert.equal(calls, 2);
});

test("saved-poem titles anonymize known names and retry invalid titles", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    const prompt = JSON.parse(init.body).contents[0].parts[0].text;
    assert.doesNotMatch(prompt, /遥|三浦\s*灯/u);
    const title = calls++ === 0 ? "あ".repeat(25) : "小さな光";
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ title }) }] } }] });
  });
  assert.equal(await generateGeminiPoemTitle({
    apiKey: "test-key", text: "遥と三浦灯が歩いた", visitorName: "遥", studentName: "三浦 灯"
  }), "小さな光");
  assert.equal(calls, 2);
});

test("poem generation retries a missing title and rejects repeated invalid titles", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    const title = calls++ === 0 ? "" : "改行\n題名";
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ title, lines: ["一", "二", "三"] }) }] } }] });
  });
  await assert.rejects(generateGeminiStory({ apiKey: "test-key", stage: "poem", ...phrases }),
    (error) => error instanceof GeminiStoryError && error.status === 502);
  assert.equal(calls, 2);
});

test("provider failures remain typed so the caller can use its fallback", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 429 }));
  await assert.rejects(() => generateGeminiStory({ apiKey: "test-key", stage: "poem", ...phrases }),
    (error) => error instanceof GeminiStoryError && error.status === 429);
  t.mock.method(globalThis, "fetch", async () => { throw new DOMException("timeout", "TimeoutError"); });
  await assert.rejects(() => generateGeminiStory({ apiKey: "test-key", stage: "poem", ...phrases }),
    (error) => error instanceof GeminiStoryError && error.status === 504);
  t.mock.method(globalThis, "fetch", async () => { throw new TypeError("fetch failed"); });
  await assert.rejects(() => generateGeminiStory({ apiKey: "test-key", stage: "poem", ...phrases }),
    (error) => error instanceof GeminiStoryError && error.status === 502 && error.message === "Gemini connection failed.");
});

test("flower phrase uses all four labels and retries output outside 8–13 characters", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    const prompt = JSON.parse(init.body).contents[0].parts[0].text;
    for (const label of ["原動力: 探究", "興味・関心: 背景・成り立ち", "思考・行動パターン: 慎重", "持ち味: 柔軟"]) {
      assert.ok(prompt.includes(label));
    }
    if (calls === 1) assert.match(prompt, /前回の花言葉は3文字で条件外でした/u);
    const hanakotaba = calls++ === 0 ? "短すぎ" : "風を受けて歩いてゆく";
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ hanakotaba }) }] } }] });
  });
  assert.equal(await generateHanakotaba({ apiKey: "test-key", selections }), "風を受けて歩いてゆく");
  assert.equal(calls, 2);
});

test("flower phrase rejects repeated invalid responses", async (t) => {
  mockGemini(t, { hanakotaba: "「風を受けて歩いてゆく」" });
  await assert.rejects(generateHanakotaba({ apiKey: "test-key", selections }),
    (error) => error instanceof GeminiStoryError && error.status === 502 && error.message.endsWith("(disallowed characters)."));
});

test("flower phrase retries missing JSON with specific feedback without logging content", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    const prompt = JSON.parse(init.body).contents[0].parts[0].text;
    if (calls++ === 1) assert.match(prompt, /前回は指定されたJSON形式/u);
    return Response.json({ candidates: [{ content: { parts: [{ text: "{}" }] } }] });
  });
  await assert.rejects(generateHanakotaba({ apiKey: "test-key", selections }),
    (error) => error instanceof GeminiStoryError && error.message.endsWith("(missing or invalid JSON phrase)."));
  assert.equal(calls, 2);
});

test("flower phrase enforces the 8–13 character boundaries", async (t) => {
  let value = "あ".repeat(7);
  mockGemini(t, { get hanakotaba() { return value; } });
  await assert.rejects(generateHanakotaba({ apiKey: "test-key", selections }), GeminiStoryError);
  value = "あ".repeat(8);
  assert.equal(await generateHanakotaba({ apiKey: "test-key", selections }), value);
  value = "あ".repeat(13);
  assert.equal(await generateHanakotaba({ apiKey: "test-key", selections }), value);
  value = "あ".repeat(14);
  await assert.rejects(generateHanakotaba({ apiKey: "test-key", selections }), GeminiStoryError);
});

test("flower generation uses all four answers and rejects names outside its real-flower list", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    const request = JSON.parse(init.body);
    for (const label of ["原動力: 探究", "興味・関心: 背景・成り立ち", "思考・行動パターン: 慎重", "持ち味: 柔軟"]) {
      assert.ok(request.contents[0].parts[0].text.includes(label));
    }
    const flower = calls++ === 0 ? "架空の花" : "バラ";
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ flower }) }] } }] });
  });
  assert.equal(await generateFlower({ apiKey: "test-key", selections }), "バラ");
  assert.equal(calls, 2);
});

test("flower backfill stops on concurrent updates and never saves subsequent records", async () => {
  const saved = [];
  await assert.rejects(backfillFlowers({
    rows: [{ selections }, { selections }, { selections }],
    selectionsFor: (row) => row.selections,
    generate: async () => "バラ",
    save: async (row, flower) => { saved.push([row, flower]); return saved.length === 1; }
  }), /Record changed; stopped after 1 updates/u);
  assert.equal(saved.length, 2);
});
