import { categories, genreFor, genres, validSelections } from "./story-data.mjs";
import { studentCategories, temporaryStudentSelections, validStudentSelections } from "./student-profiles.mjs";

const scenes = {
  mystery: ["閉じた祖母の店に、鍵を返しに行った", "椅子の裏に祖母の字で「疲れたらおいで」とあった", "主人公は鍵を戻し、湯を沸かした"],
  adventure: ["海の向こうへ、返事のない手紙を届けに行った", "手紙の宛先は、帰り道を忘れた子の故郷だった", "主人公は白い地図に、来た道を描いた"],
  human: ["父と仲違いしたまま、借りた傘を返しに行った", "傘の柄には、父が直した小さな継ぎ目があった", "主人公は傘を開き、父を雨に誘った"],
  youth: ["卒業式のあと、渡せなかった手紙を握っていた", "机の中には、相手からの同じ日付の手紙があった", "主人公は封筒を持ち、相手を追いかけた"],
  science: ["消える街の最後の音を、端末に録りに行った", "録音には、街の名を呼ぶ子どもの声が残っていた", "主人公は音を消さず、明日へ送った"],
  suspense: ["幼い日の約束を確かめに、古い部屋へ戻った", "録音には、友達を守ろうとした自分の声があった", "主人公は戸を開け、友達の名を呼んだ"],
  historical: ["祭りの記録から、消えた町の名を探していた", "空欄は、遠くへ去った人が帰る場所だった", "主人公は余白に小さな旗を描いた"],
  magical: ["夜明けに、窓の外を泳ぐ光の魚を見た", "魚の光は、もう会えない人が編んだ毛布と同じ色だった", "主人公は窓を開け、朝を迎えた"],
  horror: ["夜の廊下で、誰もいない足音を聞いた", "それは迷子の頃、迎えに来た祖母の靴の音だった", "主人公は灯りをつけ、戸を開けた"],
  philosophy: ["答えのない問いを、古いノートに書いた", "前の頁には、同じ問いを抱いた誰かの跡があった", "主人公は答えず、隣に一行書き足した"],
  slice: ["雨の日、帰りが遅い人の席に湯呑みを置いた", "湯呑みの底には、その人が描いた小さな花があった", "主人公は湯を注ぎ、窓を少し開けた"],
  surreal: ["朝、影が先に家を出て行くのを見た", "影は、主人公が言えなかった挨拶を届けていた", "主人公は影に追いつき、自分の手で手を振った"]
};
const visitorActions = {
  reflect: "出来事を思い返した", instinct: "気になる方へ踏み出した",
  experiment: "自分から声をかけてみた", observe: "手元の小さな跡を見つめた"
};
const studentActions = {
  ideas: "見落とした場所を指さした", insight: "小さな変化に気づいた",
  design: "手がかりを一つずつ並べた", expression: "思いを言葉にした",
  realization: "最初の一歩を踏み出した", refinement: "小さな傷を丁寧に直した",
  coCreation: "一緒に確かめようと声をかけた", drive: "皆に声をかけて動き出した"
};
const studentAffinities = {
  motivation: { inquiry: "inquiry", expression: "curiosity", solution: "achievement", emotion: "care",
    change: "achievement", empathy: "care", creation: "curiosity", contribution: "care", aspiration: "achievement" },
  interest: { people: "people", aesthetics: "culture", society: "society", technology: "making",
    story: "culture", nature: "unknown", life: "people", future: "unknown" },
  action: { intuitive: "instinct", analytical: "reflect", observant: "observe", experimental: "experiment",
    dialogue: "experiment", structured: "reflect", editorial: "reflect", exploratory: "observe", active: "instinct" },
  quality: { ideas: "ideas", insight: "empathy", design: "organize", expression: "ideas",
    realization: "organize", refinement: "organize", coCreation: "involve", drive: "involve" }
};
const visitorMotivations = {
  curiosity: "気になって", inquiry: "確かめたくて",
  achievement: "やり遂げたくて", care: "誰かを思って"
};
const titles = {
  mystery: "椅子の下の鍵", adventure: "白い地図の道", human: "傘の継ぎ目",
  youth: "同じ日付の手紙", science: "明日の音", suspense: "開けたままの戸",
  historical: "余白の旗", magical: "朝を泳ぐ光", horror: "迎えの足音",
  philosophy: "問いの隣に", slice: "窓辺の湯呑み", surreal: "影の挨拶"
};

function label(category, value) {
  return categories.find((entry) => entry.id === category)?.choices.find(([id]) => id === value)?.[1] ?? "";
}

/** @param {{code: string, booth: string, name: string}} student */
export function temporaryStudent(student) {
  return {
    code: student.code, booth: student.booth, name: student.name,
    selections: temporaryStudentSelections(student.code), selectionsTemporary: true
  };
}

/** @param {Record<string, string>} selections
 * @param {string} genreId
 * @param {import("./visit-types").Student[]} students
 * @param {boolean} [includeTemporary]
 */
export function secondChapterCandidates(selections, genreId, students, includeTemporary = false) {
  if (!validSelections(selections) || !Object.hasOwn(genres, genreId)) {
    throw new Error("Invalid visitor selections or genre.");
  }
  return students.filter((student) => (includeTemporary || !student.selectionsTemporary) && validStudentSelections(student.selections))
    .map((student) => {
      const affinity = Object.fromEntries(categories.map(({ id }) => [id, studentAffinities[id][student.selections[id]]]));
      const shared = categories.filter(({ id }) => selections[id] === affinity[id]);
      const genreMatch = genreFor(affinity).id === genreId;
      const score = shared.length * 2 + Number(genreMatch);
      const reason = shared.length
        ? `あなたの「${label(shared[0].id, selections[shared[0].id])}」と学生の「${studentCategories.find((entry) => entry.id === shared[0].id).choices.find(([id]) => id === student.selections[shared[0].id])[1]}」がつながります。`
        : genreMatch ? "選んだジャンルにつながる視点を持っています。"
          : `学生の「${studentCategories.find((entry) => entry.id === "quality").choices.find(([id]) => id === student.selections.quality)[1]}」という持ち味が物語を広げます。`;
      return { student, score, reason };
    })
    .sort((a, b) => b.score - a.score || a.student.code.localeCompare(b.student.code))
    .slice(0, 3)
    .map(({ student, reason }) => {
      const [opening, discovery, ending] = scenes[genreId];
      const sections = [
        `${visitorMotivations[selections.motivation]}、主人公は${opening}。`,
        `${visitorActions[selections.action]}。隣の人は${studentActions[student.selections.quality]}。`,
        `すると${discovery}。`,
        `${ending}。`
      ];
      return {
        studentCode: student.code, studentName: student.name, selections: student.selections, temporary: student.selectionsTemporary === true, reason,
        synopsis: `${sections[0]}${sections[1]}その先で、思いがけない発見が待っています。`,
        story: { title: titles[genreId], sections }
      };
    });
}
