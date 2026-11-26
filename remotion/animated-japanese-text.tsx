import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { JapaneseFontStyles } from "./text";

type AnimatedJapaneseTextProps = {
  text: string;
  startFrame: number;
  fadeOutStart: number;
  fadeOutEnd: number;
  fontSize?: number;
};

export const AnimatedJapaneseText = ({
  text,
  startFrame,
  fadeOutStart,
  fadeOutEnd,
  fontSize = 84,
}: AnimatedJapaneseTextProps) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const characters = Array.from(text);
  const entrance = spring({
    frame: frame - startFrame,
    fps,
    config: { damping: 20, mass: 0.9, stiffness: 100 },
  });
  const opacity = interpolate(
    frame,
    [startFrame, startFrame + 22, fadeOutStart, fadeOutEnd],
    [0, 1, 1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  return (
    <>
      <JapaneseFontStyles />
      <div
        style={{
          color: "#f8f2e8",
          fontFamily: '"ExhibitionMincho", serif',
          fontSize,
          fontWeight: 400,
          height: 1450,
          left: "50%",
          letterSpacing: "0.16em",
          lineHeight: 1.5,
          opacity,
          position: "absolute",
          textAlign: "center",
          textOrientation: "mixed",
          top: "50%",
          transform: `translate(-50%, -50%) translateY(${(1 - entrance) * 70}px) scale(${0.94 + entrance * 0.06})`,
          writingMode: "vertical-rl",
        }}
      >
        {characters.map((character, index) => {
          const revealStart = startFrame + 22 + index * 3;
          const characterOpacity = interpolate(
            frame,
            [revealStart, revealStart + 10],
            [0, 1],
            {
              easing: Easing.out(Easing.cubic),
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            },
          );
          const rise = (1 - characterOpacity) * 16;

          return (
            <span
              key={`${character}-${index}`}
              style={{
                display: "inline-block",
                opacity: characterOpacity,
                transform: `translateY(${rise}px)`,
              }}
            >
              {character}
            </span>
          );
        })}
      </div>
    </>
  );
};
