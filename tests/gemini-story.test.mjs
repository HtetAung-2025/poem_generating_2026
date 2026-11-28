import assert from "node:assert/strict";
import test from "node:test";
import { GeminiStoryError, generateGeminiStory } from "../lib/gemini-story.mjs";
import { countCharacters } from "../lib/story.mjs";

const sections = {
  ki: "祖母の店を閉じる夜、主人公は返すはずの鍵を握ったまま、戸口に残された空の湯呑みを見つめていた。",
  sho: "三浦灯が見せた消えかけた看板の裏には、毎晩違う人が書いた日付があり、主人公は店を離れられずにいた。",
  ten: "日付は閉店を惜しむ印ではなく、病気の祖母の代わりに誰かが店を開けた記録だった。最後には、明日の日付と空欄があった。",
  ketsu: "主人公は鍵を返す手を止め、空欄に自分の名前を書いた。翌朝、戸口に椅子を一脚出すと、あの湯呑みを両手で包む人が来た。"
};

const finalInput = {
  apiKey: "test-only-key", stage: "final", genre: "日常ミステリー", opening: sections.ki,
  draft: `${sections.ki}\n\n${sections.sho}`, fallbackTitle: "湯呑みの向こう側"
};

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
      stage: "opening",
      genre: "幻想文学",
      visitorName: "主人公",
      selections: {},
      fallbackTitle: "影の物語"
    }),
    (error) => error instanceof GeminiStoryError && error.status === 503
  );
});

test("a completed story requires all four stages and renders them in story order", async (t) => {
  // The provider may serialize object keys in a different order.
  mockGemini(t, { title: "明日の空欄", sections: {
    ketsu: sections.ketsu, ten: sections.ten, ki: sections.ki, sho: sections.sho
  } }, (url, request, headers) => {
    assert.ok(url.pathname.endsWith("/gemini-2.5-flash:generateContent"));
    assert.equal(headers["x-goog-api-key"], finalInput.apiKey);
    const schema = request.generationConfig.responseSchema;
    assert.deepEqual(schema.properties.sections.required, ["ki", "sho", "ten", "ketsu"]);
    assert.ok(request.contents[0].parts[0].text.includes(finalInput.draft));
    const prompt = request.contents[0].parts[0].text;
    assert.match(prompt, /起・導入.*Saved opening/u);
    assert.match(prompt, /承・展開.*Current novel/u);
    assert.match(prompt, /転・転換.*意外だが納得できる/u);
    assert.match(prompt, /結・結末.*自分で選ぶ具体的な行動/u);
    assert.match(prompt, /感動（kandō）/u);
    assert.match(prompt, /高校生が一度読んで理解できる/u);
  });
  const story = await generateGeminiStory(finalInput);
  assert.equal(story.title, "明日の空欄");
  assert.equal(story.text, Object.values(sections).join("\n\n"));
});

test("the saved opening and draft are anonymized in transit and the exact opening is kept locally", async (t) => {
  const opening = sections.ki.replaceAll("主人公", "遥");
  mockGemini(t, { title: "明日の空欄", sections }, (_url, request) => {
    const payload = JSON.stringify(request);
    assert.ok(!payload.includes("遥"));
    assert.match(payload, /原動力: 誰かのために/u);
    assert.match(payload, /思考・行動のパターン: じっくり観察する/u);
    assert.ok(payload.includes("消えかけた看板"));
  });
  const story = await generateGeminiStory({
    ...finalInput, visitorName: "遥", opening,
    draft: `${opening}\n\n${sections.sho}`,
    selections: { motivation: "care", interest: "people", action: "observe", quality: "empathy" },
    encounters: [{ name: "三浦灯", source: { motif: "消えかけた看板" } }]
  });
  assert.equal(story.text.split("\n\n")[0], opening);
});

test("missing, empty, extra, or labeled stages and rewritten openings are rejected", async (t) => {
  const withoutTurn = { ki: sections.ki, sho: sections.sho, ketsu: sections.ketsu };
  for (const invalid of [
    { title: "題名", text: Object.values(sections).join("\n\n") },
    { sections: withoutTurn },
    { sections: { ...sections, ten: " " } },
    { sections: { ...sections, epilogue: "翌年のこと。" } },
    { sections: { ...sections, sho: `承：${sections.sho}` } },
    { sections: { ...sections, sho: `${sections.sho}\n別の段落。` } },
    { sections: { ...sections, ki: "ある日、知らない町に着いた。" } },
    null
  ]) {
    mockGemini(t, invalid);
    await assert.rejects(() => generateGeminiStory(finalInput),
      (error) => error instanceof GeminiStoryError && error.status === 502);
  }
});

test("final length counts punctuation and excludes paragraph whitespace", async (t) => {
  const remaining = 300 - countCharacters(sections.ki + sections.sho + sections.ten);
  const boundary = { ...sections, ketsu: "あ".repeat(remaining - 1) + "。" };
  mockGemini(t, { sections: boundary });
  const accepted = await generateGeminiStory(finalInput);
  assert.equal(countCharacters(accepted.text), 300);
  assert.ok(accepted.text.length > 300);
  mockGemini(t, { sections: { ...boundary, ketsu: boundary.ketsu + "。" } });
  await assert.rejects(() => generateGeminiStory(finalInput), /too long/);
  mockGemini(t, { sections: { ki: sections.ki, sho: "鍵を拾った。", ten: "父がいた。", ketsu: "帰った。" } });
  await assert.rejects(() => generateGeminiStory(finalInput), /too short/);
});

test("second chapter enforces 140 code points including paragraph breaks and requires a title", async (t) => {
  const second = { apiKey: "test-key", stage: "second", genre: "幻想文学",
    selections: { motivation: "curiosity", interest: "people", action: "reflect", quality: "empathy" },
    student: { selections: { motivation: "creation", interest: "technology", action: "active", quality: "expression" } } };
  const boundary = { ki: "あ".repeat(130) + "🌸", sho: "い", ten: "う", ketsu: "え" };
  mockGemini(t, { title: "窓", sections: boundary }, (_url, request) => {
    const prompt = request.contents[0].parts[0].text;
    assert.match(prompt, /原動力: 好奇心/u);
    assert.match(prompt, /原動力: 創造/u);
    assert.match(prompt, /持ち味: 表現/u);
  });
  assert.equal([...(await generateGeminiStory(second)).text].length, 140);
  mockGemini(t, { title: "窓", sections: { ...boundary, ketsu: "え。" } });
  await assert.rejects(() => generateGeminiStory(second), /too long/);
  mockGemini(t, { title: "", sections: boundary });
  await assert.rejects(() => generateGeminiStory(second), /title is invalid/);
});

test("second chapter retries an overlong story once, then reports an error if it is still too long", async (t) => {
  const second = { apiKey: "test-key", stage: "second", genre: "幻想文学" };
  const overlong = { title: "窓", sections: { ki: "あ".repeat(135), sho: "い", ten: "う", ketsu: "え" } };
  const valid = { title: "窓", sections: { ki: "朝。", sho: "昼。", ten: "夕。", ketsu: "夜。" } };
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    calls++;
    const prompt = JSON.parse(init.body).contents[0].parts[0].text;
    if (calls === 2) assert.match(prompt, /前回の本文は140文字を超えた/u);
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(calls === 1 ? overlong : valid) }] } }] });
  });
  assert.equal((await generateGeminiStory(second)).text, Object.values(valid.sections).join("\n\n"));
  assert.equal(calls, 2);

  calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(overlong) }] } }] });
  });
  await assert.rejects(() => generateGeminiStory(second), /too long/);
  assert.equal(calls, 2);
});

test("opening and encounter stages retain their sentence response contract and configurable model", async (t) => {
  for (const stage of ["opening", "encounter"]) {
    mockGemini(t, { title: "明日の空欄", text: sections[stage === "opening" ? "ki" : "sho"] }, (url, request) => {
      assert.ok(url.pathname.endsWith("/custom-model:generateContent"));
      assert.ok(request.generationConfig.responseSchema.required.includes("text"));
    });
    const result = await generateGeminiStory({ ...finalInput, stage, model: "custom-model" });
    assert.equal(result.text, sections[stage === "opening" ? "ki" : "sho"]);
  }
});

test("new openings are not constrained by an unseen template and encounters use the actual draft", async (t) => {
  const template = "まだ読んでいない定型の書き出し。";
  mockGemini(t, { title: "明日の空欄", text: sections.ki }, (_url, request) => {
    const prompt = request.contents[0].parts[0].text;
    assert.ok(!prompt.includes(template));
    assert.ok(!prompt.includes("Saved opening:"));
  });
  await generateGeminiStory({ ...finalInput, stage: "opening", opening: template, draft: "" });

  mockGemini(t, { text: sections.sho }, (_url, request) => {
    const prompt = request.contents[0].parts[0].text;
    assert.ok(!prompt.includes(template));
    assert.ok(prompt.includes(`Current novel: ${finalInput.draft}`));
    assert.ok(prompt.includes("Student name: 三浦灯"));
  });
  await generateGeminiStory({
    ...finalInput, stage: "encounter", opening: template,
    student: { name: "三浦 灯", source: { motif: "消えかけた看板" } }
  });
});

test("provider failures remain typed so the caller can use its fallback", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 429 }));
  await assert.rejects(() => generateGeminiStory(finalInput),
    (error) => error instanceof GeminiStoryError && error.status === 429);
  t.mock.method(globalThis, "fetch", async () => { throw new DOMException("timeout", "TimeoutError"); });
  await assert.rejects(() => generateGeminiStory(finalInput),
    (error) => error instanceof GeminiStoryError && error.status === 504);
});
