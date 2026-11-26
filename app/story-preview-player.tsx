"use client";

import { Player } from "@remotion/player";
import { NovelStory, type NovelStoryProps } from "@/remotion/novel-story";

export default function StoryPreviewPlayer(props: NovelStoryProps) {
  return <Player
    component={NovelStory}
    inputProps={props}
    durationInFrames={450}
    compositionWidth={1080}
    compositionHeight={1920}
    fps={30}
    controls
    autoPlay
    showVolumeControls={false}
    style={{ width: "100%", maxWidth: "min(360px, calc(65vh * 9 / 16))", margin: "12px auto", aspectRatio: "9 / 16", background: "#080a12" }}
    errorFallback={() => <p role="status">プレビューを再生できませんでした。保存用の動画ができたら、こちらでご覧いただけます。</p>}
  />;
}
