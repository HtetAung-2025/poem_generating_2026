import {
  Easing,
  Img,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { useMemo, useState } from "react";
import { interpolateHexColor, JapaneseFontStyles } from "./text";
import type { VisitorVideoData } from "../lib/visit-types";
import { buildVisitorVideoSections, compactStoryVideoSections } from "../lib/story-video.mjs";

type StoryMotion = "quiet" | "converge" | "kinetic" | "elegant";
type StorySections = {
  originalThoughts: string;
  encounter: string;
  transformation: string;
  finalMessage: string;
};

export type NovelStoryProps = {
  title: string;
  sections: StorySections;
  coverUrl: string | null;
};

export type VisitorNovelStoryProps = { storyData: VisitorVideoData };

export function VisitorNovelStory({ storyData }: VisitorNovelStoryProps) {
  const sections = useMemo(() => buildVisitorVideoSections(storyData), [storyData]);
  return <NovelStory
    title={storyData.novelTitle}
    coverUrl={storyData.coverImage}
    sections={sections}
  />;
}

type StoryScene = {
  id: string;
  label: string;
  section: keyof StorySections;
  text: string;
  start: number;
  end: number;
  motion: StoryMotion;
  maxFontSize: number;
  stagger: number;
  accent: string;
};

const sceneTemplates: Omit<StoryScene, "text">[] = [
  {
    id: "before",
    label: "はじまり",
    section: "originalThoughts",
    start: 0,
    end: 90,
    motion: "quiet",
    maxFontSize: 70,
    stagger: 2.8,
    accent: "#8c9aaf",
  },
  {
    id: "encounter",
    label: "出会い",
    section: "encounter",
    start: 90,
    end: 210,
    motion: "converge",
    maxFontSize: 68,
    stagger: 2.1,
    accent: "#a9c5e8",
  },
  {
    id: "transformation",
    label: "変化",
    section: "transformation",
    start: 210,
    end: 360,
    motion: "kinetic",
    maxFontSize: 82,
    stagger: 1.45,
    accent: "#e5aa91",
  },
  {
    id: "new-self",
    label: "結び",
    section: "finalMessage",
    start: 360,
    end: 450,
    motion: "elegant",
    maxFontSize: 74,
    stagger: 2.6,
    accent: "#e6d0a6",
  },
];

const backgrounds = [
  { frame: 0, color: "#080b12" },
  { frame: 90, color: "#101724" },
  { frame: 210, color: "#1d1d2b" },
  { frame: 360, color: "#28202b" },
  { frame: 449, color: "#080a10" },
];

const TRANSITION_FRAMES = 9;
const TEXT_AREA = { width: 900, height: 1250 };

function fitFontSize(characterCount: number, maxFontSize: number) {
  let low = 18;
  let high = maxFontSize;

  for (let attempt = 0; attempt < 18; attempt += 1) {
    const candidate = (low + high) / 2;
    const columns = Math.floor(TEXT_AREA.width / (candidate * 1.48));
    const charactersPerColumn = Math.floor(TEXT_AREA.height / candidate);

    if (columns * charactersPerColumn >= characterCount) {
      low = candidate;
    } else {
      high = candidate;
    }
  }

  return Math.floor(Math.max(18, Math.min(maxFontSize, low)));
}

const sceneOpacity = (frame: number, scene: StoryScene) => {
  const fadeInStart =
    scene.start === 0 ? 0 : scene.start - TRANSITION_FRAMES;
  const fadeInEnd =
    scene.start === 0 ? 18 : scene.start + TRANSITION_FRAMES;
  const fadeOutStart =
    scene.end === 450 ? 432 : scene.end - TRANSITION_FRAMES;
  const fadeOutEnd =
    scene.end === 450 ? 449 : scene.end + TRANSITION_FRAMES;
  const fadeIn = interpolate(frame, [fadeInStart, fadeInEnd], [0, 1], {
    easing: Easing.inOut(Easing.quad),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const fadeOut = interpolate(frame, [fadeOutStart, fadeOutEnd], [1, 0], {
    easing: Easing.inOut(Easing.quad),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return Math.min(fadeIn, fadeOut);
};

const StorySceneLayer = ({ scene }: { scene: StoryScene }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const characters = useMemo(() => Array.from(scene.text), [scene.text]);
  const fittedFont = useMemo(
    () => fitFontSize(Math.max(1, characters.length), scene.maxFontSize),
    [characters.length, scene.maxFontSize],
  );
  const opacity = sceneOpacity(frame, scene);
  const entranceFrame = Math.max(0, scene.start - TRANSITION_FRAMES);
  const entrance = spring({
    frame: frame - entranceFrame,
    fps,
    config:
      scene.motion === "kinetic"
        ? { damping: 12, mass: 0.75, stiffness: 125 }
        : { damping: 21, mass: 1, stiffness: 82 },
  });
  const localFrame = Math.max(0, frame - scene.start);
  const duration = scene.end - scene.start;
  const fontSize = interpolate(
    localFrame,
    [0, 30, duration * 0.65, duration],
    [fittedFont * 0.88, fittedFont * 1.04, fittedFont * 1.04, fittedFont * 0.96],
    {
      easing: Easing.inOut(Easing.cubic),
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    },
  );
  const movement = interpolate(entrance, [0, 1], [1, 0]);
  const x = scene.motion === "converge"
    ? interpolate(localFrame, [0, 48, duration], [-18, 12, 0], {
        easing: Easing.inOut(Easing.quad),
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : scene.motion === "kinetic"
      ? Math.sin(localFrame / 11) * 28 * (1 - movement)
      : 0;
  const y =
    scene.motion === "quiet" || scene.motion === "elegant"
      ? movement * (scene.motion === "quiet" ? 42 : 24)
      : scene.motion === "kinetic"
        ? Math.cos(localFrame / 13) * 22 * (1 - movement)
        : 0;
  const scale =
    scene.motion === "kinetic"
      ? interpolate(
          localFrame,
          [0, 28, 72, duration],
          [0.78, 1.12, 0.96, 1],
          {
            easing: Easing.inOut(Easing.cubic),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          },
        )
      : interpolate(entrance, [0, 1], [0.94, 1]);
  const firstCharacterFrame = Math.max(
    0,
    scene.start - TRANSITION_FRAMES + 12,
  );
  const availableRevealFrames = Math.max(
    1,
    scene.end - firstCharacterFrame - TRANSITION_FRAMES,
  );
  const stagger = Math.min(
    scene.stagger,
    availableRevealFrames / Math.max(1, characters.length - 1),
  );
  const lightX = interpolate(
    localFrame,
    [0, duration * 0.5, duration],
    scene.motion === "converge" ? [8, 50, 50] : [50, 62, 45],
    {
      easing: Easing.inOut(Easing.quad),
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    },
  );

  return (
    <div
      style={{
        height: "100%",
        inset: 0,
        opacity,
        overflow: "hidden",
        pointerEvents: "none",
        position: "absolute",
        width: "100%",
      }}
    >
      <div
        style={{
          background: `radial-gradient(ellipse at ${lightX}% 48%, ${scene.accent}38 0%, transparent 64%)`,
          inset: 0,
          opacity: scene.motion === "quiet" ? 0.35 : 0.8,
          position: "absolute",
        }}
      />
      {scene.motion === "converge" && (
        <div
          style={{
            background: `radial-gradient(circle, ${scene.accent}42 0%, transparent 68%)`,
            height: 720,
            left: interpolate(localFrame, [0, duration], [-500, 300], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
            position: "absolute",
            top: 560,
            width: 720,
          }}
        />
      )}
      <div
        style={{
          color: `${scene.accent}`,
          fontFamily: '"ExhibitionMincho", serif',
          fontSize: 24,
          left: "50%",
          letterSpacing: "0.32em",
          opacity,
          position: "absolute",
          textAlign: "center",
          top: 480,
          transform: "translateX(-50%)",
        }}
      >
        {scene.label}
      </div>
      <div
        style={{
          alignItems: "center",
          display: "flex",
          height: TEXT_AREA.height,
          justifyContent: "center",
          left: "50%",
          position: "absolute",
          top: 1180,
          transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) scale(${scale})`,
          width: TEXT_AREA.width,
        }}
      >
        <div
          style={{
            fontFamily: '"ExhibitionMincho", serif',
            fontSize,
            height: "100%",
            letterSpacing: scene.motion === "kinetic" ? "0.12em" : "0.16em",
            lineHeight: 1.48,
            overflow: "hidden",
            textAlign: "center",
            textOrientation: "mixed",
            whiteSpace: "normal",
            wordBreak: "break-all",
            writingMode: "vertical-rl",
          }}
        >
          {characters.map((character, index) => {
            const start = firstCharacterFrame + index * stagger;
            const reveal = interpolate(frame, [start, start + 12], [0, 1], {
              easing: Easing.out(Easing.cubic),
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            const side = index % 2 === 0 ? -1 : 1;
            const opposingX =
              scene.motion === "converge" ? side * (1 - reveal) * 92 : 0;
            const kineticX =
              scene.motion === "kinetic"
                ? Math.sin(index * 0.8) * (1 - reveal) * 42
                : 0;
            const kineticScale =
              scene.motion === "kinetic" ? 0.72 + reveal * 0.28 : 1;
            const rise =
              (1 - reveal) *
              (scene.motion === "quiet"
                ? 28
                : scene.motion === "kinetic"
                  ? 58
                  : 34);

            return (
              <span
                key={`${scene.id}-${index}`}
                style={{
                  display: "inline-block",
                  opacity: reveal,
                  transform: `translate3d(${opposingX + kineticX}px, ${rise}px, 0) scale(${kineticScale})`,
                  textShadow:
                    scene.motion === "kinetic"
                      ? `0 0 24px ${scene.accent}88`
                      : "none",
                }}
              >
                {character}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const NovelStory = ({ title, sections, coverUrl }: NovelStoryProps) => {
  const frame = useCurrentFrame();
  const background = interpolateHexColor(frame, backgrounds);
  const endingFade = interpolate(frame, [425, 449], [0, 0.96], {
    easing: Easing.inOut(Easing.cubic),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const lightScale = interpolate(frame, [0, 210, 360, 449], [0.92, 1.15, 1, 0.88]);
  const titleOpacity = interpolate(frame, [0, 16, 72, 96], [0, 1, 1, 0], {
    easing: Easing.inOut(Easing.quad),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const coverOpacity = interpolate(frame, [0, 18, 72, 90], [0, 0.92, 0.92, 0], {
    easing: Easing.inOut(Easing.quad),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const scenes = useMemo(() => {
    const excerpts = compactStoryVideoSections(sections);
    return sceneTemplates.map((scene) => ({ ...scene, text: excerpts[scene.section] }));
  }, [sections]);

  return (
    <div
      style={{
        backgroundColor: background,
        color: "#f4efe4",
        height: "100%",
        overflow: "hidden",
        position: "relative",
        width: "100%",
      }}
    >
      <JapaneseFontStyles />
      <div
        style={{
          background:
            "radial-gradient(ellipse at 50% 46%, rgba(255,255,255,0.07), transparent 68%)",
          inset: 0,
          position: "absolute",
          transform: `scale(${lightScale})`,
        }}
      />
      {coverUrl && frame < 90 && <CoverArtwork src={coverUrl} opacity={coverOpacity} />}
      {title.trim() && (
        <div
          style={{
            color: "#f4efe4",
            fontFamily: '"ExhibitionMincho", serif',
            fontSize: Math.min(54, 600 / Math.max(12, title.length)),
            left: 390,
            maxHeight: 150,
            opacity: titleOpacity,
            overflow: "hidden",
            position: "absolute",
            textAlign: "left",
            textOverflow: "ellipsis",
            top: 240,
            whiteSpace: "normal",
            width: 610,
          }}
        >
          {title}
        </div>
      )}
      {scenes.filter((scene) =>
        scene.text && frame >= scene.start - TRANSITION_FRAMES && frame <= scene.end + TRANSITION_FRAMES,
      ).map((scene) => (
        <StorySceneLayer key={scene.id} scene={scene} />
      ))}
      <div
        style={{
          backgroundColor: "#05070b",
          inset: 0,
          opacity: endingFade,
          pointerEvents: "none",
          position: "absolute",
        }}
      />
    </div>
  );
};

const CoverArtwork = ({ src, opacity }: { src: string; opacity: number }) => {
  const [failed, setFailed] = useState(false);
  if (failed) return null;

  return (
    <Img
      src={src}
      onError={() => setFailed(true)}
      style={{
        border: "1px solid rgba(244,239,228,0.45)",
        borderRadius: 10,
        boxShadow: "0 16px 70px rgba(0,0,0,0.48)",
        height: 380,
        left: 72,
        objectFit: "cover",
        opacity,
        position: "absolute",
        top: 100,
        width: 280,
      }}
    />
  );
};
