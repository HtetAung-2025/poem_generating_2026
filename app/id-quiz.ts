import { categories } from "@/lib/story-data.mjs";

export type QuizCategory = "motivation" | "interest" | "action" | "quality";
export type QuizOption = { label: string } & ({ next: string; result?: never } | { result: string; next?: never });
export type QuizQuestion = { category: QuizCategory; prompt: string; options: QuizOption[] };

export const quizCategories: QuizCategory[] = ["motivation", "interest", "action", "quality"];
export const quizQuestions: Record<string, QuizQuestion> = {
  "motivation-1": {
    category: "motivation", prompt: "何かを始めるきっかけは？", options: [
      { label: "「これ気になる！」", next: "motivation-a" },
      { label: "「あの人に見せたい！」", next: "motivation-b" },
      { label: "「こうなったらいいのに！」", next: "motivation-c" }
    ]
  },
  "motivation-a": {
    category: "motivation", prompt: "休みの日、時間を忘れてやっているのは？", options: [
      { label: "気になったことを、とことん調べている", result: "inquiry" },
      { label: "絵・文章・服などで、自分らしさを出している", result: "expression" },
      { label: "思いついたものを、ゼロから形にしている", result: "creation" }
    ]
  },
  "motivation-b": {
    category: "motivation", prompt: "誰かのためにやったとき、いちばん嬉しいのは？", options: [
      { label: "相手が思わず「うわっ」と声を上げたとき", result: "emotion" },
      { label: "「それ、わかる」と笑い合えたとき", result: "empathy" },
      { label: "「助かった、ありがとう」と言われたとき", result: "contribution" }
    ]
  },
  "motivation-c": {
    category: "motivation", prompt: "心に残っているのは？", options: [
      { label: "「なんでこうなんだろう」と引っかかった出来事", result: "change" },
      { label: "「かっこいいな」と見とれた誰かの姿", result: "aspiration" }
    ]
  },
  "interest-1": {
    category: "interest", prompt: "気づくと、頭の中で始まっているのは？", options: [
      { label: "「素敵だな」「あの人、いま何を思ってるんだろう」", next: "interest-a" },
      { label: "「これ、どうなってるんだろう」", result: "technology" },
      { label: "「これ、いつからあるんだろう」「この先どうなるんだろう」", next: "interest-c" }
    ]
  },
  "interest-a": {
    category: "interest", prompt: "思わず見てしまうのは？", options: [
      { label: "しぐさや表情", result: "people" },
      { label: "色やバランス、全体の空気", result: "aesthetics" }
    ]
  },
  "interest-c": {
    category: "interest", prompt: "どちらの方が気になる？", options: [
      { label: "「昔はどうだったんだろう」", result: "story" },
      { label: "「10年後はどうなってるんだろう」", result: "future" }
    ]
  },
  "action-1": {
    category: "action", prompt: "新しいことが決まった日の朝、あなたは？", options: [
      { label: "もう手を動かしている", result: "intuitive" },
      { label: "誰かにLINEしている", result: "dialogue" },
      { label: "ノートやメモを開いている", next: "action-c" }
    ]
  },
  "action-c": {
    category: "action", prompt: "ノートに最初に書くのは？", options: [
      { label: "集めた情報や数字の一覧", result: "analytical" },
      { label: "頭の中の考え。", result: "observant" },
      { label: "日付つきの予定表", result: "structured" }
    ]
  },
  "quality-1": {
    category: "quality", prompt: "友達に言われやすいのは？", options: [
      { label: "「行動力あるよね」", next: "quality-a" },
      { label: "「合わせ上手だよね」", next: "quality-b" },
      { label: "「ブレないよね」", next: "quality-c" }
    ]
  },
  "quality-a": {
    category: "quality", prompt: "「行動力あるよね」と言われるのは？", options: [
      { label: "初めてのことに、ひとりでも飛び込んだとき", result: "ideas" },
      { label: "「こっちだよ」と声をかけて、みんながついてきたとき", result: "refinement" }
    ]
  },
  "quality-b": {
    category: "quality", prompt: "「合わせ上手」と言われるのは？", options: [
      { label: "予定が急に変わっても、慌てずに動けたとき", result: "insight" },
      { label: "落ち込んでいる人の隣に、自然といるとき", result: "realization" }
    ]
  },
  "quality-c": {
    category: "quality", prompt: "「ブレない」と言われるのは？", options: [
      { label: "「あの人は、一度言ったら必ずやってくれる」", result: "design" },
      { label: "「あの人、毎日ずっと続けてるよね」", result: "expression" }
    ]
  }
};

export function describeQuizResults(picks: Record<string, string>) {
  return quizCategories.map((id) => {
    const category = categories.find((item) => item.id === id);
    const choice = category?.choices.find(([key]) => key === picks[id]);
    const answer = Object.values(quizQuestions)
      .filter((question) => question.category === id)
      .flatMap((question) => question.options)
      .find((option) => option.result === picks[id]);
    if (!category || !choice || !answer) throw new Error(`Invalid quiz result for ${id}.`);
    return { id, category: category.label, label: choice[1], answer: answer.label };
  });
}
