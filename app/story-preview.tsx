"use client";

import { Component, lazy, Suspense, useState } from "react";
import type { ReactNode } from "react";
import type { Story } from "@/lib/visit-types";
import { extractStoryVideoSections } from "@/lib/story-video.mjs";

const PreviewPlayer = lazy(() => import("./story-preview-player"));
export type PreviewSections = ReturnType<typeof extractStoryVideoSections>;

class PreviewBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <p role="status">プレビューを開けませんでした。ページを再読み込みするか、完成した保存用の動画をご覧ください。</p>
      : this.props.children;
  }
}

export function StoryPreview({ story, coverUrl, sections }: {
  story: Story; coverUrl: string | null; sections?: PreviewSections;
}) {
  const [opened, setOpened] = useState(false);
  return <div className="story-preview">
    <p>保存用の動画を待たずに、この小説の物語動画をご覧いただけます。</p>
    {opened ? <PreviewBoundary><Suspense fallback={<p role="status">物語動画を開いています…</p>}>
      <PreviewPlayer title={story.title} coverUrl={coverUrl} sections={sections ?? extractStoryVideoSections({ story })}/>
    </Suspense></PreviewBoundary> :
      <button className="button button-primary full-width" type="button" onClick={() => setOpened(true)}>
        今すぐ物語動画を見る
      </button>}
  </div>;
}
