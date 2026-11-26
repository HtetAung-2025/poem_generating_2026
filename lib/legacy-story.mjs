const countCharacters = (text) => [...text.replace(/\s/gu, "")].length;

function edition(title, paragraphs, videoLines, accent) {
  const body = paragraphs.join("\n\n");
  return { title, body, videoLines, accent, count: countCharacters(body) };
}

// The combination of motifs determines a turning point and a shared outcome.
// Each detail used here is part of a saved original, never a previous rewrite.
const turns = {
  sign: ({ sign }) => ({
    title: "ひと文字が残るまで",
    turn: `通りの先で${sign.motif}の${sign.detail.mark}が灯り、${sign.detail.signal}。`,
    discovery: "裏口で待っていた人は、私の手もとを見ると、探しものが見つかったように息を吐いた。",
    close: "外へ出ると、誰かを待つ灯りが、通りにひと文字だけ残っていた。",
    coda: "帰る間際、持ち主が灯りを落とした。裏口までの道は、もう暗くてもわかった。",
    accent: "sign"
  }),
  rain: ({ rain }) => ({
    title: "雨の切れ目",
    turn: `${rain.motif}が${rain.detail.beat}だけ途切れ、奥の部屋から${rain.detail.response}が返った。`,
    discovery: "返事を待ってもう一度立ち止まると、音を返した人が戸を開けて、私の手もとを指さした。",
    close: "戸口を離れても、私の足音は、あの二拍と同じ速さで続いた。",
    coda: "戸を出るとき、今度は私が二拍ぶん待った。小さな返事が、雨の向こうから聞こえた。",
    accent: "rain"
  }),
  window: ({ window }) => ({
    title: "窓を開くひと",
    turn: `${window.motif}から、${window.detail.beam}が足もとへ伸びた。`,
    discovery: `階段の途中で振り返ると、窓を開けた人が私の手もとを見て${window.detail.gesture}。`,
    close: "階段の下で見上げると、窓の向こうにも朝が来ていた。",
    coda: "階段を下りるとき、私も窓に手を振った。朝の光は、さっきより一段低いところまで届いていた。",
    accent: "window"
  }),
  "rain+sign": ({ rain, sign }) => ({
    title: "雨が灯す文字",
    turn: `${rain.motif}が${rain.detail.beat}途切れるたび、${sign.motif}の${sign.detail.mark}が明滅した。`,
    discovery: `灯りが指した裏口で、濡れた袖の人が${rain.detail.beat}ぶん机を叩き、私の手もとを指さした。`,
    close: "裏口を閉じると、雨だけが残った。二拍ぶんの静けさに、私はもう驚かなかった。",
    coda: "外へ出ると看板の光が消えた。戸口からはまだ、あの二拍が私を見送っていた。",
    accent: "rain"
  }),
  "rain+window": ({ rain, window }) => ({
    title: "朝と雨のあいだ",
    turn: `${rain.motif}に${rain.detail.beat}の間が空き、合わせるように${window.motif}から光が差した。`,
    discovery: `階段を照らす${window.detail.beam}の先で、さっきの物音を返していた人が${window.detail.gesture}。`,
    close: "私が手を振ると、雨上がりの窓にも、もうひとつの手が映った。",
    coda: "帰るころには雨が上がっていた。開いた窓から、濡れた道の色だけがよく見えた。",
    accent: "window"
  }),
  "sign+window": ({ sign, window }) => ({
    title: "灯りを渡す窓",
    turn: `${sign.motif}の${sign.detail.mark}が消えた。${window.motif}から光が差し、同じ道を照らした。`,
    discovery: `${window.detail.beam}の先に落ちた影をたどると、裏口から顔を出した人が${window.detail.gesture}。`,
    close: "窓の下まで戻ると、もう誰も、暗いところで立ち止まっていなかった。",
    coda: "帰りは窓の光だけで歩けた。振り向くと、消えた文字の跡に朝が差していた。",
    accent: "sign"
  }),
  "rain+sign+window": ({ rain, sign, window }) => ({
    title: "夜明けの返事",
    turn: `${rain.motif}が${rain.detail.beat}途切れるたび、${sign.motif}の${sign.detail.mark}が明滅した。`,
    discovery: `${window.motif}から${window.detail.beam}が裏口を照らした。そこで合図を返していた人が私に気づき、${window.detail.gesture}。`,
    close: "帰り際、私が窓へ手を振ると、看板は返事のように一度だけ明滅した。",
    coda: "看板が消え、雨が止んでも、開いた窓からの光が帰る人の道を照らしていた。",
    accent: "window"
  })
};

export function composeLegacy(original, encounters, { final = false } = {}) {
  const { scene } = original;
  const sources = Object.fromEntries(encounters.map(({ source }) => [source.kind, source]));
  const key = Object.keys(sources).sort().join("+");
  if (!key && !final) return original;

  const incident = key ? turns[key](sources) : {
    title: scene.world.title,
    turn: scene.world.hint,
    discovery: "印を手がかりに辺りを見回すと、探しものを口にしながら近づいてくる人がいた。",
    coda: "私は立ち止まって一度だけ振り返り、それから来たときと違う道を選んだ。",
    accent: "original"
  };
  const outcome = scene.world.act;
  const opening = scene.opening + scene.object + scene.motive;
  const middle = incident.turn + scene.action + incident.discovery;
  const ending = scene.quality + outcome + (final ? incident.coda : incident.close);
  const title = incident.title;
  let story = edition(title, [opening, middle, ending], [
    scene.opening, incident.turn, final ? incident.coda : incident.close
  ], incident.accent);

  if (final && story.count > 300) {
    story = edition(title, [scene.opening + scene.object,
      middle, outcome + incident.coda], [scene.opening, incident.turn, incident.coda], incident.accent);
  }
  if (final && story.count < 140) {
    story = edition(title, [opening + scene.world.hint, middle, ending + scene.echo],
      [scene.opening, incident.turn, incident.coda], incident.accent);
  }
  if (final && (story.count < 140 || story.count > 300)) {
    throw new RangeError("The final story must contain 140–300 characters.");
  }
  return story;
}
