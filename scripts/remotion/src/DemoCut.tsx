import { Fragment, useEffect, useRef, useState } from 'react';
import {
  AbsoluteFill,
  OffthreadVideo,
  Sequence,
  cancelRender,
  continueRender,
  delayRender,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';

/**
 * One cut of the end-to-end demo: a title card, the edited recording with a
 * caption band under it, and an end card. The recording sits above the band,
 * so a caption never covers the control in use. Colours and type are the
 * live site's dark look (assets/landing.css) and its own fonts (assets/fonts).
 */

/** The live site's dark tokens, from assets/landing.css. */
const T = {
  bg: '#0a0806',
  border: '#302a22',
  t1: '#f5f0e4',
  t2: '#d8ccb0',
  t3: '#a89878',
  rust: '#e06530',
  amber: '#e8b44a',
  teal: '#4ca8a8',
  mono: "'JetBrains Mono', 'SF Mono', Menlo, monospace",
  sans: "'Inter', system-ui, -apple-system, sans-serif",
} as const;

export const VIDEO_HEIGHT = 620;
/** Captions are at least 28 px at 1280 by 720; this cut sets them at 30. */
const CAPTION_PX = 30;

export type Piece = { id: string; from: number; frames: number; speed: number; caption: string };
export type Cue = { start: number; end: number; text: string };
export type DemoCutProps = {
  body: string;
  titleFrames: number;
  bodyFrames: number;
  endFrames: number;
  pieces: Piece[];
  cues: Cue[];
};

export const DEMO_DEFAULTS: DemoCutProps = { body: '', titleFrames: 60, bodyFrames: 30, endFrames: 60, pieces: [], cues: [] };

function useSiteFonts() {
  const [handle] = useState(() => delayRender('the site fonts'));
  useEffect(() => {
    const faces = [
      new FontFace('Inter', `url(${staticFile('fonts/inter-latin-wght-normal.woff2')}) format('woff2')`, { weight: '100 900' }),
      new FontFace('JetBrains Mono', `url(${staticFile('fonts/jetbrains-mono-latin-wght-normal.woff2')}) format('woff2')`, { weight: '100 800' }),
    ];
    Promise.all(faces.map((face) => face.load()))
      .then((loaded) => {
        loaded.forEach((face) => document.fonts.add(face));
        continueRender(handle);
      })
      .catch((error) => cancelRender(error));
  }, [handle]);
}

export const DemoCut: React.FC<DemoCutProps> = ({ body, titleFrames, bodyFrames, endFrames, pieces, cues }) => {
  useSiteFonts();
  return (
    <AbsoluteFill style={{ background: T.bg, color: T.t1, fontFamily: T.sans }}>
      <Sequence durationInFrames={titleFrames} name="Title">
        <TitleCard frames={titleFrames} />
      </Sequence>
      <Sequence from={titleFrames} durationInFrames={bodyFrames} name="Recording">
        <AbsoluteFill>
          <div style={{ position: 'absolute', top: 0, left: 0, width: 1280, height: VIDEO_HEIGHT, overflow: 'hidden' }}>
            {body ? <OffthreadVideo src={staticFile(body)} muted style={{ width: 1280, height: VIDEO_HEIGHT }} /> : null}
          </div>
          <Band pieces={pieces} cues={cues} titleFrames={titleFrames} />
        </AbsoluteFill>
      </Sequence>
      <Sequence from={titleFrames + bodyFrames} durationInFrames={endFrames} name="End">
        <EndCard frames={endFrames} />
      </Sequence>
    </AbsoluteFill>
  );
};

const Band: React.FC<{ pieces: Piece[]; cues: Cue[]; titleFrames: number }> = ({ pieces, cues, titleFrames }) => {
  const frame = useCurrentFrame();
  const absolute = frame + titleFrames;
  const cue = cues.find((c) => absolute >= c.start && absolute < c.end);
  const piece = pieces.find((p) => frame >= p.from && frame < p.from + p.frames);
  const fadeIn = cue ? interpolate(absolute, [cue.start, cue.start + 6], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 0;
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = line.current;
    if (el && el.scrollWidth > el.clientWidth + 1) {
      cancelRender(new Error(`The caption "${cue?.text}" does not fit on one line.`));
    }
  }, [cue?.text]);
  return (
    <div
      style={{
        position: 'absolute', left: 0, right: 0, top: VIDEO_HEIGHT, bottom: 0,
        background: T.bg, borderTop: `1px solid ${T.border}`,
        display: 'flex', alignItems: 'center', gap: 24, padding: '0 40px',
      }}
    >
      <p
        ref={line}
        style={{
          flex: 1, margin: 0, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden',
          fontFamily: T.sans, fontSize: CAPTION_PX, fontWeight: 500, lineHeight: 1.25,
          letterSpacing: '-0.01em', color: T.t1, opacity: fadeIn,
        }}
      >
        {cue?.text ?? ''}
      </p>
      {piece && piece.speed > 1 ? (
        <span
          aria-label={`${piece.speed} times speed`}
          style={{
            fontFamily: T.mono, fontSize: 22, fontWeight: 700, color: T.amber,
            border: `1.5px solid ${T.amber}`, borderRadius: 6, padding: '3px 12px', letterSpacing: '0.02em',
          }}
        >
          {piece.speed}x
        </span>
      ) : null}
    </div>
  );
};

const Mark: React.FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size} viewBox="7.46 7.46 49.08 49.08" aria-hidden="true">
    <g stroke={T.t1} strokeWidth="1.6" opacity="0.5">
      <line x1="32" y1="32" x2="37.63" y2="10.98" />
      <line x1="32" y1="32" x2="53.02" y2="26.37" />
      <line x1="32" y1="32" x2="47.39" y2="47.39" />
      <line x1="32" y1="32" x2="26.37" y2="53.02" />
      <line x1="32" y1="32" x2="10.98" y2="37.63" />
      <line x1="32" y1="32" x2="16.61" y2="16.61" />
    </g>
    <circle cx="32" cy="32" r="9.2" fill={T.amber} opacity="0.08" />
    <circle cx="32" cy="32" r="5.12" fill={T.amber} />
    <circle cx="37.63" cy="10.98" r="3.52" fill={T.rust} />
    <circle cx="53.02" cy="26.37" r="3.52" fill={T.amber} />
    <circle cx="47.39" cy="47.39" r="3.52" fill={T.teal} />
    <circle cx="26.37" cy="53.02" r="3.52" fill={T.rust} />
    <circle cx="10.98" cy="37.63" r="3.52" fill={T.teal} />
    <circle cx="16.61" cy="16.61" r="3.52" fill={T.amber} />
  </svg>
);

const Wordmark: React.FC<{ px: number }> = ({ px }) => (
  <span style={{ fontFamily: T.mono, fontSize: px, fontWeight: 800, letterSpacing: '0.04em', color: T.t1 }}>
    PARA<span style={{ color: T.amber }}>COSM</span>
  </span>
);

function useFade(frames: number) {
  const frame = useCurrentFrame();
  return interpolate(frame, [0, 8, frames - 8, frames], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
}

const TitleCard: React.FC<{ frames: number }> = ({ frames }) => {
  const opacity = useFade(frames);
  return (
    <AbsoluteFill style={{ background: T.bg, alignItems: 'center', justifyContent: 'center', opacity }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 18, marginBottom: 36 }}>
        <Mark size={64} />
        <Wordmark px={34} />
      </div>
      <h1 style={{ margin: 0, fontFamily: T.sans, fontSize: 46, fontWeight: 600, letterSpacing: '-0.02em', color: T.t1 }}>
        Paracosm: the open-source digital twin API
      </h1>
      <p style={{ margin: '18px 0 0', fontFamily: T.sans, fontSize: 28, fontWeight: 400, color: T.t2 }}>
        Simulate any what-if as divergent timelines.
      </p>
    </AbsoluteFill>
  );
};

const EndCard: React.FC<{ frames: number }> = ({ frames }) => {
  const opacity = useFade(frames);
  const rows: Array<[string, string]> = [
    ['TRY IT', 'paracosm.agentos.sh'],
    ['SOURCE', 'github.com/framerslab/paracosm'],
    ['INSTALL', 'npm install paracosm'],
  ];
  return (
    <AbsoluteFill style={{ background: T.bg, alignItems: 'center', justifyContent: 'center', opacity }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 44 }}>
        <Mark size={52} />
        <Wordmark px={28} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'auto auto', columnGap: 32, rowGap: 22, alignItems: 'baseline' }}>
        {rows.map(([label, value]) => (
          <Fragment key={label}>
            <span style={{ fontFamily: T.mono, fontSize: 18, fontWeight: 700, letterSpacing: '0.12em', color: T.t3, textAlign: 'right' }}>{label}</span>
            <span style={{ fontFamily: T.mono, fontSize: 34, fontWeight: 600, color: T.t1 }}>{value}</span>
          </Fragment>
        ))}
      </div>
    </AbsoluteFill>
  );
};
