export const categories = [
  { id: "motivation", label: "原動力", part: "上のかたち", icon: "spark", question: "あなたを動かすものは？", choices: [
    ["curiosity", "好奇心", "circle"],
    ["inquiry", "探究心", "diamond"],
    ["achievement", "達成感", "hexagon"],
    ["care", "誰かのために", "petals"]
  ] },
  { id: "interest", label: "興味・関心", part: "真ん中のかたち", icon: "orbit", question: "つい目を向けるものは？", choices: [
    ["people", "人", "half"],
    ["making", "ものづくり", "block"],
    ["culture", "文化", "arch"],
    ["society", "社会", "trapezoid"],
    ["unknown", "未知のこと", "wave"]
  ] },
  { id: "action", label: "思考・行動のパターン", part: "下のかたち", icon: "steps", question: "新しい場面で、どう動く？", choices: [
    ["reflect", "深く考える", "triangle"],
    ["instinct", "直感で動く", "slant"],
    ["experiment", "試してみる", "capsule"],
    ["observe", "じっくり観察する", "pentagon"]
  ] },
  { id: "quality", label: "持ち味", part: "小さなしるし", icon: "asterisk", question: "あなたらしさが表れるのは？", choices: [
    ["empathy", "人の気持ちに気づく", "spark"],
    ["ideas", "発想を広げる", "star"],
    ["organize", "物事を整理する", "plus"],
    ["involve", "周囲を巻き込む", "pinwheel"]
  ] }
];

export const genreMap = {
  curiosity:   { people: "youth", making: "magical", culture: "historical", society: "mystery", unknown: "adventure" },
  inquiry:     { people: "suspense", making: "science", culture: "mystery", society: "surreal", unknown: "horror" },
  achievement: { people: "youth", making: "human", culture: "historical", society: "surreal", unknown: "adventure" },
  care:        { people: "human", making: "slice", culture: "magical", society: "surreal", unknown: "philosophy" }
};

export const genres = {
  mystery:    ["日常ミステリー", "日常に隠された謎"],
  adventure:  ["冒険ファンタジー", "未知の世界への冒険"],
  human:      ["ヒューマンドラマ", "人間関係と感情"],
  youth:      ["青春・恋愛小説", "出会い、成長、恋愛"],
  science:    ["SF（近未来小説）", "技術と未来"],
  suspense:   ["心理サスペンス", "心理、秘密、疑問"],
  historical: ["歴史小説", "歴史と文化"],
  magical:    ["幻想文学", "現実と幻想の融合"],
  horror:     ["ホラー小説", "恐怖と不思議な現象"],
  philosophy: ["哲学・思索小説", "人生や存在への問い"],
  slice:      ["日常・癒やし小説", "日常の小さな幸せ"],
  surreal:    ["シュール・不思議小説", "常識がひっくり返る不思議な世界"]
};

// The earliest saved manuscripts have a genre label but no genre ID.
/** @type {Record<string, string>} */
export const legacyGenreIds = {
  "出会いのドラマ": "human",
  "ものづくりファンタジー": "magical",
  "街の伝承ファンタジー": "magical",
  "街歩きミステリー": "mystery",
  "心理ミステリー": "suspense",
  "発明SF": "science",
  "社会派ミステリー": "mystery",
  "近未来SF": "science",
  "青春小説": "youth",
  "創作青春小説": "youth",
  "継承の物語": "historical",
  "まちづくり小説": "human",
  "開拓の冒険小説": "adventure",
  "修理工房のドラマ": "human",
  "記憶の寓話": "magical",
  "ご近所群像劇": "human",
  "小さな旅のSF": "science"
};

export const motives = {
  curiosity: "その先を見届けたくなった。",
  inquiry: "合図の意味を突き止めたかった。",
  achievement: "今日こそ最後までやり遂げたかった。",
  care: "向こうで待つ人がいる気がした。"
};

export const interests = {
  people: "向こうに、息を潜める気配があった。",
  making: "戸の継ぎ目だけが、最近直された跡を残していた。",
  culture: "戸の取っ手は、人の手でつやが出ていた。",
  society: "戸口の下に、つまずかないよう板が渡してあった。",
  unknown: "案内図の空白は、その戸の位置と重なっていた。"
};

export const actions = {
  reflect: "合図の順を思い返してから、戸に近づいた。",
  instinct: "返事がしたほうへ、ためらわず踏み出した。",
  experiment: "戸を軽く叩き、どこから響きが返るか試した。",
  observe: "取っ手に置いた手を止め、次の合図を待った。"
};

export const qualities = {
  empathy: "向こうの沈黙に気づき、先に名乗った。",
  ideas: "さっきの合図に、こちらから続きを返した。",
  organize: "音と光の向きを照らし合わせ、入る場所を見定めた。",
  involve: "そばの人に声をかけ、いっしょに戸を開けた。"
};

export function genreFor(selections) {
  const id = genreMap[selections.motivation][selections.interest];
  const [label, description] = genres[id];
  return { id, label, description };
}

// Each source includes the presentation detail, the approved demo text,
// and the dramatic details the composer can carry into a different setting.
export const demoStudents = [
  {
    code: "K01", booth: "01", name: "三浦 灯", project: "消えかけの商店街",
    selections: { motivation: "inquiry", interest: "culture", action: "observe", quality: "empathy" },
    presentation: "祖父の店の看板を撮影し、消えかけた文字を手がかりに、商店街の記憶をたどるWebアーカイブを制作しました。",
    source: {
      motif: "消えかけた看板", title: "最後の一文字", kind: "sign",
      detail: { mark: "最後の一文字", signal: "裏口を照らした" },
      body: "閉店の晩、祖父の店の消えかけた看板には、最後の一文字だけが残っていた。いつもは読めなかったその光が、荷物を運ぶ私の足元を照らした。祖父は裏口を開けて待っていて、私は初めて、店の表からは見えない帰り道を知った。"
    }
  },
  {
    code: "K02", booth: "02", name: "瀬戸 雨音", project: "雨の採譜室",
    selections: { motivation: "curiosity", interest: "making", action: "experiment", quality: "organize" },
    presentation: "軒下で録った雨音を波形にし、音の切れ目を触ってたどれるWeb作品にしました。制作のきっかけは、隣の席から返ってきた二拍です。",
    source: {
      motif: "雨音", title: "二拍ぶんの静けさ", kind: "rain",
      detail: { beat: "二拍", response: "机を叩く音" },
      body: "午後の教室で、軒を打つ雨音に合わせて机を叩いた。雨が二拍だけ途切れたところで、隣の席から同じリズムが返ってきた。私は録音を止めずに待った。翌日の波形には、あの人も話しかけたかったのだと気づいた二拍が、雨よりはっきり残っていた。"
    }
  },
  {
    code: "K03", booth: "03", name: "朝倉 窓", project: "午前五時の窓辺",
    selections: { motivation: "care", interest: "people", action: "reflect", quality: "ideas" },
    presentation: "団地の窓から差し込む朝の光を観察し、開くたびに景色が変わるWebインスタレーションを制作しました。",
    source: {
      motif: "夜明けに開く窓", title: "五時の合図", kind: "window",
      detail: { beam: "細い朝の光", gesture: "手を振った" },
      body: "夜明けに開く窓を見上げると、細い朝の光が階段の途中を照らした。その窓を毎朝開ける人は、いつも声をかけずに手を振った。私が荷物を抱えた日も、光が先に足元へ届いた。あれは、暗い階段を渡る私のための合図だった。"
    }
  }
];

const boothMotifs = [
  "しおり", "封筒", "地図", "絵はがき", "ガラス瓶", "置き時計", "白い傘", "手帳", "切符", "革の鞄",
  "小箱", "木札", "写真", "リボン", "紙の舟", "手ぬぐい", "花瓶", "貝殻", "白い石", "古い鍵",
  "ランタン", "手鏡", "手紙", "額縁", "メモ", "色鉛筆", "手袋", "ノート", "鈴", "木のボタン",
  "鉛筆立て", "マグカップ", "かご", "小皿", "風鈴", "万年筆", "地球儀", "望遠鏡", "方位磁針", "オルゴール",
  "画用紙", "ポスター", "ランプ", "紙袋", "記念切手", "裁縫箱", "サイコロ", "巾着", "絵筆", "木彫りの鳥",
  "トランプ", "レコード", "小さな旗", "標本箱", "鉢植え", "色付きのタイル", "アルバム"
];

export const students = [
  ...demoStudents,
  ...boothMotifs.map((motif, index) => {
    const booth = String(demoStudents.length + index + 1).padStart(2, "0");
    return {
      code: "K" + booth, booth, name: "学生" + booth,
      project: null, selections: null,
      source: { motif, kind: "sign", detail: { mark: "小さな印" } }
    };
  })
];

export function validSelections(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  return Object.keys(input).length === categories.length &&
    categories.every(({ id, choices }) => choices.some(([key]) => key === input[id]));
}
