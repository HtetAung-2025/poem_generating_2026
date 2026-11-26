import { Composition } from "remotion";
import {
  CinematicTypography,
  EmotionalTypography,
  MinimalTypography,
} from "./text";
import {
  NovelStory,
  VisitorNovelStory,
  type NovelStoryProps,
  type VisitorNovelStoryProps,
} from "./novel-story";
import { BasicJapaneseText } from "./basic-japanese";

const emptyNovelStoryProps: NovelStoryProps = {
  title: "",
  sections: {
    originalThoughts: "",
    encounter: "",
    transformation: "",
    finalMessage: "",
  },
  coverUrl: null,
};

const emptyVisitorStoryProps: VisitorNovelStoryProps = {
  storyData: {
    visitorId: "",
    originalThought: "",
    studentInteractions: [],
    encounteredPerspectives: [],
    emotionalChange: "",
    novelTitle: "",
    novelText: "",
    finalMessage: "",
    coverImage: null,
  },
};

export const RemotionRoot = () => (
  <>
    <Composition
      id="BasicJapaneseText"
      component={BasicJapaneseText}
      width={1080}
      height={1920}
      fps={30}
      durationInFrames={450}
    />
    <Composition
      id="VerticalMinimal"
      component={MinimalTypography}
      width={1080}
      height={1920}
      fps={30}
      durationInFrames={450}
    />
    <Composition
      id="VerticalCinematic"
      component={CinematicTypography}
      width={1080}
      height={1920}
      fps={30}
      durationInFrames={450}
    />
    <Composition
      id="VerticalEmotional"
      component={EmotionalTypography}
      width={1080}
      height={1920}
      fps={30}
      durationInFrames={450}
    />
    <Composition
      id="NovelStory"
      component={NovelStory}
      defaultProps={emptyNovelStoryProps}
      width={1080}
      height={1920}
      fps={30}
      durationInFrames={450}
    />
    <Composition
      id="VisitorStory"
      component={VisitorNovelStory}
      defaultProps={emptyVisitorStoryProps}
      width={1080}
      height={1920}
      fps={30}
      durationInFrames={450}
    />
  </>
);
