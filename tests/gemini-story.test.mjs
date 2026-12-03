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
const novelOpening = "遥は町のケーキコンテストで、ぶどうを使った新作ケーキを作ろうと思いついた。";
const anonymizedNovelOpening = novelOpening.replaceAll("遥", "主人公");
const novelBaseSentence = "三浦灯は材料の分量を記録した。";
function novelSectionsForLength(length) {
  const ki = anonymizedNovelOpening;
  const ten = "あ".repeat(20);
  const ketsuLength = length - countCharacters(`${ki}${novelBaseSentence}${ten}`);
  return { ki, sho: novelBaseSentence, ten, ketsu: "あ".repeat(ketsuLength) };
}
const anonymizedNovelSections = novelSectionsForLength(142);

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

test("poem generation uses an anonymized story and preserves short lines", async (t) => {
  const poem = "小さな約束を手のひらに\n今日の続きを歩いてゆく\n明日の椅子をひとつ置こう";
  mockGemini(t, { lines: poem.split("\n") }, (_url, request) => {
    const prompt = request.contents[0].parts[0].text;
    assert.match(prompt, /オリジナルの日本語の短い詩/u);
    assert.match(prompt, /散文や小説の段落ではなく/u);
    assert.doesNotMatch(prompt, /遥|三浦\s*灯/u);
    assert.match(prompt, /既存の歌詞/u);
    assert.equal(request.generationConfig.responseSchema.properties.lines.type, "ARRAY");
  });
  const result = await generateGeminiStory({
    apiKey: "test-key", stage: "poem", visitorName: "遥", student: { name: "三浦 灯" },
    draft: "遥は三浦灯と椅子を並べた。"
  });
  assert.equal(result.text, poem);
});

test("poem generation uses the supplied memory and student traits again when retrying", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    calls++;
    const prompt = JSON.parse(init.body).contents[0].parts[0].text;
    assert.match(prompt, /自転車で友達と帰った/u);
    assert.match(prompt, /思い出にある言葉や情景/u);
    assert.match(prompt, /選ばれた学生のプロフィール: 原動力: 探究、興味・関心: 物語・世界観、思考・行動パターン: 観察型、持ち味: 洞察/u);
    assert.doesNotMatch(prompt, /三浦\s*灯/u);
    const lines = calls === 1 ? ["帰り道を歩いた。"] : ["自転車を押して", "友達と帰った", "同じ道をゆく"];
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ lines }) }] } }] });
  });
  const result = await generateGeminiStory({
    apiKey: "test-key", stage: "poem", memory: "自転車で友達と帰った",
    student: { name: "三浦 灯", selections: { motivation: "inquiry", interest: "story", action: "observant", quality: "insight" } }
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
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ lines }) }] } }] });
  });
  const result = await generateGeminiStory({ apiKey: "test-key", stage: "poem", draft: "短い物語。" });
  assert.equal(calls, 2);
  assert.equal(result.text.split("\n").length, 3);
});

test("poem generation rejects embedded newlines and too many lines", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    const lines = calls++ === 0 ? ["一行目\n二行目", "三行目", "四行目"] : Array(7).fill("短い行");
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ lines }) }] } }] });
  });
  await assert.rejects(
    generateGeminiStory({ apiKey: "test-key", stage: "poem", draft: "短い物語。" }),
    (error) => error instanceof GeminiStoryError && error.status === 502
  );
  assert.equal(calls, 2);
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
    assert.match(prompt, /ジャンルを自動分類/u);
    assert.match(prompt, /自然描写を定型の雰囲気づくりに使わず/u);
    assert.doesNotMatch(prompt, /Genre:/u);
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
    assert.match(payload, /原動力: 貢献/u);
    assert.match(payload, /思考・行動パターン: 観察型/u);
    assert.ok(payload.includes("消えかけた看板"));
  });
  const story = await generateGeminiStory({
    ...finalInput, visitorName: "遥", opening,
    draft: `${opening}\n\n${sections.sho}`,
    selections: { motivation: "contribution", interest: "people", action: "observant", quality: "insight" },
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

test("a completed cake novel preserves its opening and enforces 140–200 characters", async (t) => {
  const input = {
    apiKey: "test-key", stage: "novel", visitorName: "遥", opening: novelOpening,
    draft: `${novelOpening}\n\n学生は試作を始めた。`,
    selections: { motivation: "inquiry", interest: "culture", action: "experiment", quality: "ideas" },
    encounters: [{
      name: "三浦 灯", source: { motif: "消えかけた看板" },
      selections: { motivation: "inquiry", interest: "technology", action: "analytical", quality: "insight" }
    }]
  };
  mockGemini(t, { title: "二人で決めた甘さ", sections: anonymizedNovelSections }, (_url, request) => {
    const prompt = request.contents[0].parts[0].text;
    assert.deepEqual(request.generationConfig.responseSchema.properties.sections.required, ["ki", "sho", "ten", "ketsu"]);
    assert.ok(prompt.includes(`Saved opening: ${novelOpening.replaceAll("遥", "主人公")}`));
    assert.match(prompt, /140 to 200 characters, excluding whitespace and including punctuation/u);
    assert.match(prompt, /Selected student: 三浦 灯/u);
    assert.match(prompt, /思考・行動パターン: 分析型/u);
    assert.match(prompt, /持ち味: 洞察/u);
  });
  const result = await generateGeminiStory(input);
  assert.equal(result.title, "二人で決めた甘さ");
  assert.equal(result.text.split("\n\n")[0], novelOpening);
  assert.equal(countCharacters(result.text), 140);

  for (const characterCount of [139, 201]) {
    const invalid = novelSectionsForLength(characterCount + 2);
    mockGemini(t, { title: "二人で決めた甘さ", sections: invalid });
    await assert.rejects(() => generateGeminiStory(input), /140–200 characters/u);
  }
});

test("second chapter enforces 140–200 characters, excluding whitespace, and requires a title", async (t) => {
  const second = { apiKey: "test-key", stage: "second", genre: "幻想文学",
    selections: { motivation: "expression", interest: "people", action: "intuitive", quality: "insight" },
    student: { selections: { motivation: "creation", interest: "technology", action: "active", quality: "expression" } } };
  const sectionsWithLength = (length) => ({
    ki: "あ".repeat(length - 3), sho: "い", ten: "う", ketsu: "え"
  });
  const boundary = {
    ki: `${"あ".repeat(135)}🌸。`, sho: "い", ten: "う", ketsu: "え"
  };
  mockGemini(t, { title: "窓", sections: boundary }, (_url, request) => {
    const prompt = request.contents[0].parts[0].text;
    assert.match(prompt, /160〜180文字を目標にし、必ず140〜200文字に収める/u);
    assert.match(prompt, /原動力: 表現/u);
    assert.match(prompt, /原動力: 創造/u);
    assert.match(prompt, /持ち味: 表現/u);
  });
  assert.equal(countCharacters((await generateGeminiStory(second)).text), 140);
  mockGemini(t, { title: "窓", sections: sectionsWithLength(200) });
  assert.equal(countCharacters((await generateGeminiStory(second)).text), 200);
  mockGemini(t, { title: "", sections: boundary });
  await assert.rejects(() => generateGeminiStory(second), /title is invalid/);
});

test("the second-chapter opening uses only the favorite food and returns 起承 paragraphs", async (t) => {
  const sections = {
    ki: "僕は、食堂を閉める前にカレーライスの味が変わったことに気づいた。",
    sho: "作り直しても記憶の味にならず、店を継ぐか迷って手が止まった。返事の期限も迫っていた。"
  };
  mockGemini(t, { title: "変わった味", sections }, (_url, request) => {
    assert.deepEqual(request.generationConfig.responseSchema.properties.sections.required, ["ki", "sho"]);
    const prompt = request.contents[0].parts[0].text;
    assert.match(prompt, /好きな食べ物: 「カレーライス」/u);
    assert.doesNotMatch(prompt, /飲み物|果物|Student choices/u);
    assert.match(prompt, /本文と題名に「主人公」という言葉を使わない/u);
    assert.doesNotMatch(prompt, /use the Japanese fiction name "主人公"/u);
  });
  const result = await generateGeminiStory({
    apiKey: "test-key", stage: "second-opening", favorites: { food: "カレーライス" }
  });
  assert.equal(result.title, "変わった味");
  assert.deepEqual(result.text.split("\n\n"), Object.values(sections));
  assert.ok(result.text.includes("カレーライス"));
  assert.ok(countCharacters(result.text) >= 70 && countCharacters(result.text) <= 120);
});

test("the completed second chapter preserves the displayed opening and adds student-led 転結", async (t) => {
  const opening = [
    "母の教えたオムライスは、いつも卵が焦げて硬かった。僕はそれを残すのが申し訳なくて、黙々と皿を空にした。",
    "今日、独り暮らしの部屋で同じものを作ると、やはり卵は茶色く縮んだ。僕はナイフを置き、台所に立ち尽くした。"
  ];
  const sections = {
    ki: opening[0], sho: opening[1],
    ten: "三浦は皿を覗き、「少し焦げた匂い、好きだな」と笑った。",
    ketsu: "僕は卵をひと口食べ、母に写真を送った。「今度、一緒に作ろう」"
  };
  mockGemini(t, { title: "二人の味", sections }, (_url, request) => {
    const prompt = request.contents[0].parts[0].text;
    assert.match(prompt, /Saved opening:[\s\S]*母の教えたオムライス/u);
    assert.match(prompt, /ki と sho は Saved opening の二段落そのもの/u);
    assert.match(prompt, /好きな食べ物: 「オムライス」/u);
    assert.match(prompt, /選ばれた学生: 三浦灯/u);
    assert.match(prompt, /思考・行動パターン: 分析型/u);
    assert.match(prompt, /持ち味: 洞察/u);
    assert.match(prompt, /一人称なら、語り手の「僕」「私」などを最後まで変えず/u);
    assert.match(prompt, /学生の具体的な行動や会話/u);
    assert.match(prompt, /番号を物語に書かず/u);
    assert.doesNotMatch(prompt, /use the Japanese fiction name "主人公"/u);
  });
  const result = await generateGeminiStory({
    apiKey: "test-key", stage: "second", opening: opening.join("\n\n"), favorites: { food: "オムライス" },
    student: { name: "三浦灯", selections: { motivation: "inquiry", interest: "technology", action: "analytical", quality: "insight" } }
  });
  assert.equal(result.text.split("\n\n").slice(0, 2).join("\n\n"), opening.join("\n\n"));
  assert.ok(countCharacters(result.text) >= 140 && countCharacters(result.text) <= 200);
  assert.doesNotMatch(result.text, /主人公/u);
});

test("second-chapter generation retries newly written protagonist labels without changing a previous opening", async (t) => {
  const opening = ["主人公はカレーライスを作り、店の入口に看板を置いた。", "しかし客が来ず、味を変えるべきか迷った。閉店まで残り一時間だった。"];
  const valid = {
    title: "店の一皿",
    sections: {
      ki: opening[0], sho: opening[1],
      ten: "学生は看板の裏を見て、料理の名前が見えないと教えた。二人は表を向け直した。",
      ketsu: "やがて客が入ってきた。温めた皿を並べ、今日の味をそのまま出すことにした。客は一口食べ、もう一皿を頼んだ。"
    }
  };
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    const result = calls === 1
      ? { ...valid, sections: { ...valid.sections, ten: `主人公は待った。${valid.sections.ten}` } }
      : valid;
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(result) }] } }] });
  });
  const result = await generateGeminiStory({
    apiKey: "test-key", stage: "second", opening: opening.join("\n\n"), favorites: { food: "カレーライス" }
  });
  assert.equal(calls, 2);
  assert.equal(result.text, Object.values(valid.sections).join("\n\n"));
});

test("second-chapter opening rejects the protagonist label after retrying", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({
      title: "一皿", sections: { ki: `主人公はオムライスを作った。${"あ".repeat(35)}`, sho: "い".repeat(35) }
    }) }] } }] });
  });
  await assert.rejects(() => generateGeminiStory({
    apiKey: "test-key", stage: "second-opening", favorites: { food: "オムライス" }
  }), /prohibited protagonist label/u);
  assert.equal(calls, 2);
});

test("second chapter retries both short and long stories once, then reports an error if still invalid", async (t) => {
  const second = { apiKey: "test-key", stage: "second", genre: "幻想文学" };
  const sectionsWithLength = (length) => ({
    ki: "あ".repeat(length - 3), sho: "い", ten: "う", ketsu: "え"
  });
  const valid = { title: "窓", sections: sectionsWithLength(140) };
  for (const characterCount of [139, 201]) {
    const invalid = { title: "窓", sections: sectionsWithLength(characterCount) };
    let calls = 0;
    t.mock.method(globalThis, "fetch", async (_url, init) => {
      calls++;
      const prompt = JSON.parse(init.body).contents[0].parts[0].text;
      if (calls === 2) {
        assert.match(prompt, /前回の応答は形式または文字数が条件外だった/u);
        assert.match(prompt, /4段落を整え、本文を160〜180文字に調整/u);
      }
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(calls === 1 ? invalid : valid) }] } }] });
    });
    assert.equal((await generateGeminiStory(second)).text, Object.values(valid.sections).join("\n\n"));
    assert.equal(calls, 2);

    calls = 0;
    t.mock.method(globalThis, "fetch", async () => {
      calls++;
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(invalid) }] } }] });
    });
    await assert.rejects(() => generateGeminiStory(second), /140–200 characters/u);
    assert.equal(calls, 2);
  }
});

test("second chapter retries a transient Gemini gateway response once", async (t) => {
  const second = { apiKey: "test-key", stage: "second" };
  const sections = {
    ki: "あ".repeat(40), sho: "い".repeat(40), ten: "う".repeat(40), ketsu: "え".repeat(40)
  };
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    if (calls === 1) return new Response(null, { status: 502 });
    return Response.json({ candidates: [{ content: { parts: [
      { text: JSON.stringify({ title: "窓", sections }) }
    ] } }] });
  });
  const result = await generateGeminiStory(second);
  assert.equal(countCharacters(result.text), 160);
  assert.equal(calls, 2);
});

test("second-chapter opening retries a Gemini 504 response", async (t) => {
  const opening = {
    title: "名前のない注文",
    sections: {
      ki: "僕はオムライスを食堂で作り、閉店前に食べる人を待っていた。いつもより手際よく皿を並べた。",
      sho: "その日は注文票に知らない名前があり、僕は届け先を探して店を出た。行き先は昔の調理室だった。"
    }
  };
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    if (calls === 1) return new Response(null, { status: 504 });
    return Response.json({ candidates: [{ content: { parts: [
      { text: JSON.stringify(opening) }
    ] } }] });
  });
  const result = await generateGeminiStory({
    apiKey: "test-key", stage: "second-opening", favorites: { food: "オムライス" }
  });
  assert.equal(result.title, opening.title);
  assert.equal(calls, 2);
});

test("second-chapter opening retries a transient connection timeout", async (t) => {
  const opening = {
    title: "名前のない注文",
    sections: {
      ki: "僕はオムライスを食堂で作り、閉店前に食べる人を待っていた。いつもより手際よく皿を並べた。",
      sho: "その日は注文票に知らない名前があり、僕は届け先を探して店を出た。行き先は昔の調理室だった。"
    }
  };
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    if (calls === 1) throw new DOMException("timeout", "TimeoutError");
    return Response.json({ candidates: [{ content: { parts: [
      { text: JSON.stringify(opening) }
    ] } }] });
  });
  const result = await generateGeminiStory({
    apiKey: "test-key", stage: "second-opening", favorites: { food: "オムライス" }
  });
  assert.equal(result.title, opening.title);
  assert.equal(calls, 2);
});

test("second chapter retries malformed Gemini content before failing", async (t) => {
  const second = { apiKey: "test-key", stage: "second" };
  const valid = {
    title: "窓",
    sections: { ki: "あ".repeat(40), sho: "い".repeat(40), ten: "う".repeat(40), ketsu: "え".repeat(40) }
  };
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    calls++;
    const prompt = JSON.parse(init.body).contents[0].parts[0].text;
    if (calls === 2) assert.match(prompt, /前回の応答は形式または文字数が条件外/u);
    const story = calls === 1 ? { ...valid, title: "" } : valid;
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(story) }] } }] });
  });
  const result = await generateGeminiStory(second);
  assert.equal(countCharacters(result.text), 160);
  assert.equal(calls, 2);
});

test("opening and encounter stages retain their sentence response contract and configurable model", async (t) => {
  for (const stage of ["opening", "encounter"]) {
    mockGemini(t, { title: "明日の空欄", text: sections[stage === "opening" ? "ki" : "sho"] }, (url, request) => {
      assert.ok(url.pathname.endsWith("/custom-model:generateContent"));
      assert.ok(request.generationConfig.responseSchema.required.includes("text"));
      assert.doesNotMatch(request.contents[0].parts[0].text, /Genre:/u);
    });
    const result = await generateGeminiStory({ ...finalInput, stage, model: "custom-model" });
    assert.equal(result.text, sections[stage === "opening" ? "ki" : "sho"]);
  }
});

test("openings use the supplied first sentence and encounters use the actual draft", async (t) => {
  const template = "遥は町のケーキコンテストで、ぶどうを使った新作ケーキを作ろうと思いついた。";
  mockGemini(t, { title: "二人で決めた甘さ", text: template }, (_url, request) => {
    const prompt = request.contents[0].parts[0].text;
    assert.ok(prompt.includes(`Required opening: ${template}`));
    assert.ok(!prompt.includes("Saved opening:"));
  });
  await generateGeminiStory({ ...finalInput, stage: "opening", opening: template, draft: "" });

  mockGemini(t, { text: sections.sho }, (_url, request) => {
    const prompt = request.contents[0].parts[0].text;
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
