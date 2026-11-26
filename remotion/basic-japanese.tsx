import { interpolate, useCurrentFrame } from "remotion";
import { AnimatedJapaneseText } from "./animated-japanese-text";

export const BasicJapaneseText = () => {
  const frame = useCurrentFrame();
  const glow = interpolate(frame, [0, 220, 449], [0.12, 0.3, 0.12]);

  return (
    <div
      style={{
        background:
          "radial-gradient(ellipse at 50% 44%, #242b3a 0%, #11141d 47%, #080a10 100%)",
        height: "100%",
        overflow: "hidden",
        position: "relative",
        width: "100%",
      }}
    >
      <div
        style={{
          border: `1px solid rgba(220, 194, 146, ${glow})`,
          borderRadius: "50%",
          height: 720,
          left: "50%",
          position: "absolute",
          top: "50%",
          transform: `translate(-50%, -50%) scale(${interpolate(
            frame,
            [0, 225, 449],
            [0.9, 1.08, 0.9],
          )})`,
          width: 720,
        }}
      />
      <AnimatedJapaneseText
        text="物語は、ここから始まる。"
        startFrame={12}
        fadeOutStart={402}
        fadeOutEnd={449}
      />
      <div
        style={{
          bottom: 150,
          color: "rgba(248, 242, 232, 0.52)",
          fontFamily: "Arial, sans-serif",
          fontSize: 20,
          left: 0,
          letterSpacing: 7,
          opacity: interpolate(frame, [0, 40, 390, 449], [0, 1, 1, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          position: "absolute",
          textAlign: "center",
          width: "100%",
        }}
      >
        A STORY BEGINS
      </div>
    </div>
  );
};
