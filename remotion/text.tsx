import {
  Easing,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

const fontStyles = `
@font-face {
  font-family: "ExhibitionMincho";
  src: url("${staticFile("fonts/serif-ja.woff")}") format("woff");
  font-style: normal;
  font-weight: 400;
  font-display: block;
}
@font-face {
  font-family: "ExhibitionMincho";
  src: url("${staticFile("fonts/serif-ja-bold.woff")}") format("woff");
  font-style: normal;
  font-weight: 700;
  font-display: block;
}
`;

export const JapaneseFontStyles = () => <style>{fontStyles}</style>;

export type TypographyStyle = "minimal" | "cinematic" | "emotional";

type ColorStop = { frame: number; color: string };

type TypographyTheme = {
  background: ColorStop[];
  textColor: string;
  accent: string;
  maxFontSize: number;
  letterSpacing: number;
  lineHeight: number;
  characterStagger: number;
  fadeInFrames: number;
  fadeOutStart: number;
  settleFrame: number;
  xStart: number;
  xEnd: number;
  yStart: number;
  yEnd: number;
  scaleStart: number;
  scaleEnd: number;
  blurStart: number;
  lightOpacity: number;
  wobble: number;
  spring: { damping: number; mass: number; stiffness: number };
};

const themes: Record<TypographyStyle, TypographyTheme> = {
  minimal: {
    background: [
      { frame: 0, color: "#000000" },
      { frame: 449, color: "#000000" },
    ],
    textColor: "#ffffff",
    accent: "#ffffff",
    maxFontSize: 78,
    letterSpacing: 0.12,
    lineHeight: 1.55,
    characterStagger: 6.8,
    fadeInFrames: 72,
    fadeOutStart: 400,
    settleFrame: 150,
    xStart: 18,
    xEnd: 0,
    yStart: 58,
    yEnd: -12,
    scaleStart: 0.98,
    scaleEnd: 1,
    blurStart: 0,
    lightOpacity: 0,
    wobble: 0,
    spring: { damping: 24, mass: 1, stiffness: 70 },
  },
  cinematic: {
    background: [
      { frame: 0, color: "#080a12" },
      { frame: 160, color: "#111827" },
      { frame: 300, color: "#10121b" },
      { frame: 449, color: "#070910" },
    ],
    textColor: "#fffaf0",
    accent: "#b9d1ff",
    maxFontSize: 108,
    letterSpacing: 0.07,
    lineHeight: 1.42,
    characterStagger: 3.2,
    fadeInFrames: 28,
    fadeOutStart: 408,
    settleFrame: 95,
    xStart: -132,
    xEnd: 26,
    yStart: 82,
    yEnd: -18,
    scaleStart: 0.68,
    scaleEnd: 1.08,
    blurStart: 7,
    lightOpacity: 0.32,
    wobble: 2,
    spring: { damping: 15, mass: 0.8, stiffness: 110 },
  },
  emotional: {
    background: [
      { frame: 0, color: "#17131e" },
      { frame: 150, color: "#2b202b" },
      { frame: 292, color: "#1d2731" },
      { frame: 449, color: "#111722" },
    ],
    textColor: "#f7eee8",
    accent: "#e5b7a5",
    maxFontSize: 88,
    letterSpacing: 0.17,
    lineHeight: 1.58,
    characterStagger: 4.7,
    fadeInFrames: 48,
    fadeOutStart: 402,
    settleFrame: 132,
    xStart: 72,
    xEnd: -20,
    yStart: 46,
    yEnd: -10,
    scaleStart: 0.88,
    scaleEnd: 0.98,
    blurStart: 2,
    lightOpacity: 0.24,
    wobble: 4,
    spring: { damping: 22, mass: 1, stiffness: 75 },
  },
};

const hexToRgb = (hex: string) => {
  const value = hex.slice(1);
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ];
};

export const interpolateHexColor = (frame: number, stops: ColorStop[]) => {
  const nextIndex = stops.findIndex((stop) => frame <= stop.frame);
  if (nextIndex === -1) return stops[stops.length - 1].color;
  if (nextIndex === 0) return stops[0].color;

  const start = stops[nextIndex - 1];
  const end = stops[nextIndex];
  const progress = interpolate(
    frame,
    [start.frame, end.frame],
    [0, 1],
    {
      easing: Easing.inOut(Easing.quad),
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    },
  );
  const startRgb = hexToRgb(start.color);
  const endRgb = hexToRgb(end.color);
  const channels = startRgb.map((channel, index) =>
    Math.round(channel + (endRgb[index] - channel) * progress),
  );

  return `rgb(${channels.join(", ")})`;
};

const textArea = { width: 880, height: 1480 };

const getFittingFontSize = (
  characterCount: number,
  theme: TypographyTheme,
) => {
  let low = 24;
  let high = theme.maxFontSize;

  for (let attempt = 0; attempt < 18; attempt += 1) {
    const candidate = (low + high) / 2;
    const columns = Math.floor(
      textArea.width / (candidate * theme.lineHeight),
    );
    const charactersPerColumn = Math.floor(
      textArea.height / (candidate * (1 + theme.letterSpacing * 0.65)),
    );

    if (columns * charactersPerColumn >= characterCount) {
      low = candidate;
    } else {
      high = candidate;
    }
  }

  return Math.floor(Math.max(24, Math.min(theme.maxFontSize, low)));
};

export const VerticalTypography = ({
  text,
  style,
}: {
  text: string;
  style: TypographyStyle;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = themes[style];
  const characters = Array.from(text.trim());
  const fontSize = getFittingFontSize(Math.max(1, characters.length), theme);
  const entrance = spring({
    frame: frame - 12,
    fps,
    config: theme.spring,
  });
  const opacity = interpolate(
    frame,
    [0, theme.fadeInFrames, theme.fadeOutStart, 449],
    [0, 1, 1, 0],
    {
      easing: Easing.inOut(Easing.quad),
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    },
  );
  const positionProgress = interpolate(
    frame,
    [0, theme.settleFrame, theme.fadeOutStart, 449],
    [0, 1, 1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  const x = interpolate(positionProgress, [0, 1], [theme.xStart, 0]);
  const y = interpolate(positionProgress, [0, 1], [theme.yStart, 0]);
  const scale = interpolate(
    positionProgress,
    [0, 1],
    [theme.scaleStart, 1],
  );
  const blur = interpolate(
    frame,
    [0, theme.fadeInFrames, theme.fadeOutStart, 449],
    [theme.blurStart, 0, 0, theme.blurStart * 0.4],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  const letterSpacing = interpolate(
    frame,
    [0, theme.fadeInFrames + 70, theme.fadeOutStart, 449],
    [
      theme.letterSpacing * 1.55,
      theme.letterSpacing,
      theme.letterSpacing * 0.9,
      theme.letterSpacing,
    ],
    {
      easing: Easing.inOut(Easing.quad),
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    },
  );
  const revealWindow = Math.max(
    1,
    theme.fadeOutStart - theme.fadeInFrames - 20,
  );
  const stagger = Math.min(
    theme.characterStagger,
    revealWindow / Math.max(1, characters.length - 1),
  );

  return (
    <div
      style={{
        backgroundColor: interpolateHexColor(frame, theme.background),
        color: theme.textColor,
        height: "100%",
        overflow: "hidden",
        position: "relative",
        width: "100%",
      }}
    >
      <JapaneseFontStyles />
      {theme.lightOpacity > 0 && (
        <div
          style={{
            background: `radial-gradient(ellipse at ${interpolate(
              frame,
              [0, 225, 449],
              [40, 62, 48],
            )}% 42%, ${theme.accent} 0%, transparent 62%)`,
            inset: 0,
            opacity:
              theme.lightOpacity *
              interpolate(frame, [0, theme.fadeInFrames, 360, 449], [0, 1, 0.7, 0]),
            position: "absolute",
          }}
        />
      )}
      <div
        style={{
          alignItems: "center",
          display: "flex",
          height: textArea.height,
          justifyContent: "center",
          left: "50%",
          opacity,
          overflow: "hidden",
          position: "absolute",
          top: "50%",
          transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y + (1 - entrance) * 28}px)) scale(${scale * (0.96 + entrance * 0.04)})`,
          width: textArea.width,
        }}
      >
        <div
          style={{
            filter: `blur(${blur}px)`,
            fontFamily: '"ExhibitionMincho", serif',
            fontSize,
            fontWeight: style === "cinematic" ? 700 : 400,
            height: "100%",
            letterSpacing: `${letterSpacing}em`,
            lineHeight: theme.lineHeight,
            overflow: "hidden",
            textAlign: "center",
            textOrientation: "mixed",
            whiteSpace: "normal",
            wordBreak: "break-all",
            writingMode: "vertical-rl",
            ...(style === "cinematic"
              ? { textShadow: `0 0 24px ${theme.accent}55` }
              : {}),
          }}
        >
          {characters.map((character, index) => {
            const revealStart =
              theme.fadeInFrames * 0.45 + index * stagger;
            const revealDuration = Math.max(6, Math.min(20, stagger * 1.5));
            const characterOpacity = interpolate(
              frame,
              [revealStart, revealStart + revealDuration],
              [0, 1],
              {
                easing: Easing.out(Easing.cubic),
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              },
            );
            const rise = (1 - characterOpacity) * 22;
            const drift =
              Math.sin(frame / 24 + index * 0.48) * theme.wobble;

            return (
              <span
                key={`${character}-${index}`}
                style={{
                  display: "inline-block",
                  opacity: characterOpacity,
                  transform: `translateY(${rise + drift}px)`,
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

export const MinimalTypography = () => (
  <VerticalTypography text="まだ知らない自分へ" style="minimal" />
);

export const CinematicTypography = () => (
  <VerticalTypography
    text="踏み出す一歩が、まだ知らない世界の扉をひらく。"
    style="cinematic"
  />
);

export const EmotionalTypography = () => (
  <VerticalTypography
    text="人と出会うことで、まだ知らない自分に出会う。"
    style="emotional"
  />
);
