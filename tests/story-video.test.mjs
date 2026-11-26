import assert from "node:assert/strict";
import test from "node:test";
import { buildVisitorVideoData, buildVisitorVideoSections, compactStoryVideoSections, extractStoryVideoSections } from "../lib/story-video.mjs";

test("extracts distinct video sections from a saved novel and its opening", () => {
  const story = {
    title: "雨のあと",
    body: "雨の音が止むまで、私は窓辺で待っていた。\n\n灯の見つけた古い看板に、知らない誰かの返事が浮かんだ。\n\n失敗を恐れていたけれど、誰かと話すうちに新しい道もあると気づいた。\n\n私は明日、もう一度歩き出す。",
  };
  const sections = extractStoryVideoSections({
    story,
    original: { body: "雨の音が止むまで、私は窓辺で待っていた。" },
    encounters: [{ name: "灯", source: { motif: "古い看板" } }],
  });

  assert.equal(sections.originalThoughts, "雨の音が止むまで、私は窓辺で待っていた。");
  assert.match(sections.encounter, /古い看板/u);
  assert.match(sections.transformation, /気づいた/u);
  assert.equal(sections.finalMessage, "私は明日、もう一度歩き出す。");
});

test("uses a different saved novel independently and leaves missing sections empty", () => {
  const secondNovel = extractStoryVideoSections({
    story: {
      title: "遠い灯り",
      body: "地図の空白が怖くて、私は町を出られなかった。\n\n学生の話を聞き、知らない場所にも仲間がいると知った。\n\n地図を閉じずに、最初の一歩を選んだ。",
    },
    original: { body: "地図の空白が怖くて、私は町を出られなかった。" },
    encounters: [],
  });
  const incomplete = extractStoryVideoSections({ story: { body: "まだ始まっていない。" } });

  assert.equal(secondNovel.originalThoughts, "地図の空白が怖くて、私は町を出られなかった。");
  assert.match(secondNovel.encounter, /学生の話/u);
  assert.match(secondNovel.finalMessage, /最初の一歩/u);
  assert.notEqual(secondNovel.originalThoughts, incomplete.originalThoughts);
  assert.equal(incomplete.transformation, "");
});

test("builds each visitor payload only from that visitor's saved records", () => {
  const student = {
    code: "K01",
    name: "灯",
    project: "看板の物語",
    presentation: "古い看板に残る記憶について発表した。",
    source: { motif: "古い看板" },
  };
  const first = buildVisitorVideoData({
    visitorId: "AB23456789",
    drafts: [
      { story: { body: "雨の音が止むまで、私は窓辺で待っていた。" } },
      { story: { body: "雨の音が止むまで、私は窓辺で待っていた。\n\n灯は古い看板の記憶を語った。" } },
    ],
    encounters: [student],
    story: {
      title: "雨のあと",
      body: "雨の音が止むまで、私は窓辺で待っていた。\n\n灯は古い看板の記憶を語った。\n\n私は明日、もう一度歩き出す。",
    },
    coverImage: "/api/visits/AB23456789/image",
  });
  const second = buildVisitorVideoData({
    visitorId: "CD23456789",
    drafts: [{ story: { body: "地図の空白が怖くて、私は町を出られなかった。" } }],
    encounters: [],
    story: {
      title: "遠い灯り",
      body: "地図の空白が怖くて、私は町を出られなかった。",
    },
  });

  assert.equal(first.visitorId, "AB23456789");
  assert.equal(first.originalThought, "雨の音が止むまで、私は窓辺で待っていた。");
  assert.equal(first.studentInteractions[0].studentId, "K01");
  assert.equal(first.studentInteractions[0].storyContribution, "灯は古い看板の記憶を語った。");
  assert.equal(first.encounteredPerspectives[0].text, student.presentation);
  assert.equal(first.coverImage, "/api/visits/AB23456789/image");
  assert.equal(second.visitorId, "CD23456789");
  assert.equal(second.novelTitle, "遠い灯り");
  assert.deepEqual(second.studentInteractions, []);
  assert.deepEqual(second.encounteredPerspectives, []);
  assert.notEqual(first.novelText, second.novelText);
});

test("does not invent missing student records or story sections", () => {
  const data = buildVisitorVideoData({
    visitorId: "EF23456789",
    story: { title: "短い話", body: "まだ始まったばかり。" },
  });

  assert.equal(data.originalThought, "まだ始まったばかり。");
  assert.deepEqual(data.studentInteractions, []);
  assert.deepEqual(data.encounteredPerspectives, []);
  assert.equal(data.emotionalChange, "");
  assert.equal(data.finalMessage, "");
  assert.equal(data.coverImage, null);
});

test("visitors meeting the same students get their own manuscript excerpts instead of shared presentations", () => {
  const student = {
    code: "K01", name: "灯", source: { motif: "看板" },
    presentation: "全員に同じ発表内容。",
  };
  const manuscripts = [
    "遥は雨の店先で立ち止まった。\n\n看板の裏から青い封筒が落ちた。\n\n遥は返事を書く勇気があると気づいた。\n\n明日、あの店の戸をたたこう。",
    "蓮は海辺の時計を探していた。\n\n看板の矢印は潮の道を指していた。\n\n蓮は時計より約束が大切だと知った。\n\n夜明けの船で友達を迎えに行こう。",
  ];
  const sections = manuscripts.map((body, index) => buildVisitorVideoSections(buildVisitorVideoData({
    visitorId: `visitor-${index}`,
    original: { body: "以前の共通した冒頭。" },
    encounters: [student],
    story: { title: `作品${index}`, body },
  })));
  for (let index = 0; index < sections.length; index++) {
    const lines = Object.values(sections[index]);
    assert.equal(new Set(lines).size, 4);
    for (const line of lines) assert.ok(manuscripts[index].includes(line));
    assert.ok(!lines.some((line) => line.includes("全員に同じ") || line.includes("以前の共通")));
  }
  for (const key of Object.keys(sections[0])) assert.notEqual(sections[0][key], sections[1][key]);
});

test("repeated manuscript sentences are used once and selected scenes remain in story order", () => {
  const body = "古い戸が開いた。\n\n古い戸が開いた。\n\n手紙が足元に落ちた。\n\n雨音に隠れた返事に気づいた。\n\n明日、手紙を届けよう。";
  const sections = extractStoryVideoSections({
    story: { body }, encounters: [{ source: { motif: "雨音" } }],
  });
  const lines = Object.values(sections).filter(Boolean);
  assert.equal(new Set(lines).size, lines.length);
  assert.deepEqual(lines.map((line) => body.indexOf(line)),
    lines.map((line) => body.indexOf(line)).sort((a, b) => a - b));
});

test("a single saved sentence does not repeat across all four scenes", () => {
  const sections = extractStoryVideoSections({ story: { body: "夜明けの窓を開いた。" } });
  assert.deepEqual(sections, {
    originalThoughts: "夜明けの窓を開いた。", encounter: "", transformation: "", finalMessage: "",
  });
});

test("video excerpts fit their scene lengths and preserve the actual ending without changing saved text", () => {
  const source = {
    originalThoughts: "遥は知らない町の古い商店街を歩きながら、閉じられた店の戸の向こうに誰かがいることに気づいて、足を止めた。",
    encounter: "雨が何度も屋根をたたく中で、灯が見つけた看板の裏に、小さな手紙が何年も隠されていたことを知った。",
    transformation: "今まで失敗するのが怖くて誰にも声をかけられなかったけれど、手紙を読んでいるうちに、自分にも返事を書く勇気があると気づいた。",
    finalMessage: "遥は昨日までの不安を小さく折りたたんで封筒に入れ、その隣に自分の言葉で新しい約束を書いた。",
  };
  const original = structuredClone(source);
  const excerpts = compactStoryVideoSections(source);
  const limits = { originalThoughts: 28, encounter: 36, transformation: 42, finalMessage: 28 };
  for (const key of Object.keys(excerpts)) {
    assert.ok(Array.from(excerpts[key]).length <= limits[key]);
    assert.ok(source[key].includes(excerpts[key].replaceAll("…", "")));
  }
  assert.ok(excerpts.finalMessage.endsWith("新しい約束を書いた。"));
  assert.deepEqual(source, original);
});

test("shortening never displays an identical quotation twice", () => {
  const excerpts = compactStoryVideoSections({
    originalThoughts: "また明日、ここで会おう。", encounter: "雨の音が返事になった。",
    transformation: "もう怖くないと気づいた。", finalMessage: "また明日、ここで会おう。",
  });
  const lines = Object.values(excerpts).filter(Boolean);
  assert.equal(new Set(lines).size, lines.length);
});
