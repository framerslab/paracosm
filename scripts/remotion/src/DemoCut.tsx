import { Fragment, useEffect, useRef, useState } from 'react';
import {
  AbsoluteFill,
  OffthreadVideo,
  Sequence,
  cancelRender,
  continueRender,
  delayRender,
  Easing,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import { speedMark } from './speed-mark.mjs';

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

/** Height in pixels of the recording above the caption band. */
export const VIDEO_HEIGHT = 620;
/** Captions are at least 28 px at 1280 by 720; this cut sets them at 30. */
const CAPTION_PX = 30;

type Component = {
  id: string;
  name: string;
  from: number;
  frames: number;
  openFrames: number;
  holdFrames: number;
  focus: { x: number; y: number; zoom: number };
  pieces: { frames: number; speed: number }[];
};
/** A caption interval in frames from the start of the entire cut. */
export type Cue = { start: number; end: number; text: string };
/**
 * Timeline for the title, recording and end card.
 * The components start relative to the recording body, after the title.
 * The cues start and end relative to the entire cut, including the title.
 */
export type DemoCutProps = {
  titleFrames: number;
  bodyFrames: number;
  endFrames: number;
  components: Component[];
  cues: Cue[];
};

/** Placeholder timeline used when registering the composition. */
export const DEMO_DEFAULTS: DemoCutProps = { titleFrames: 60, bodyFrames: 30, endFrames: 90, components: [], cues: [] };

function useSiteFonts() {
  const [handle] = useState(() => delayRender('the site fonts'));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const faces = [
      new FontFace('Inter', `url(${staticFile('fonts/inter-latin-wght-normal.woff2')}) format('woff2')`, { weight: '100 900' }),
      new FontFace('JetBrains Mono', `url(${staticFile('fonts/jetbrains-mono-latin-wght-normal.woff2')}) format('woff2')`, { weight: '100 800' }),
    ];
    Promise.all(faces.map((face) => face.load()))
      .then((loaded) => {
        loaded.forEach((face) => document.fonts.add(face));
        setReady(true);
      })
      .catch((error) => cancelRender(error));
  }, []);
  useEffect(() => {
    if (ready) continueRender(handle);
  }, [handle, ready]);
  return ready;
}

/** Renders the recorded components with their captions and optional cards. */
export const DemoCut: React.FC<DemoCutProps> = ({ titleFrames, bodyFrames, endFrames, components, cues }) => {
  const fontsReady = useSiteFonts();
  return (
    <AbsoluteFill style={{ background: T.bg, color: T.t1, fontFamily: T.sans }}>
      {titleFrames > 0 && <Sequence durationInFrames={titleFrames} name="Title"><TitleCard /></Sequence>}
      <Sequence from={titleFrames} durationInFrames={bodyFrames} name="Recording">
        <div style={{ position: 'absolute', inset: '0 0 auto', height: VIDEO_HEIGHT, overflow: 'hidden' }}>
          {components.map((component, index) => (
            <Sequence key={component.id} name={component.name} from={component.from} durationInFrames={component.frames}>
              <Screen component={component} fadeFrames={index === 0 ? 0 : components[index - 1].from + components[index - 1].frames - component.from} />
            </Sequence>
          ))}
        </div>
        {fontsReady && <Band components={components} cues={cues} titleFrames={titleFrames} />}
      </Sequence>
      {endFrames > 0 && <Sequence from={titleFrames + bodyFrames} durationInFrames={endFrames} name="End"><EndCard /></Sequence>}
    </AbsoluteFill>
  );
};

const Screen: React.FC<{ component: Component; fadeFrames: number }> = ({ component, fadeFrames }) => {
  const frame = useCurrentFrame();
  const { openFrames, holdFrames, frames, focus, id } = component;
  const scale = interpolate(frame, [openFrames, frames - holdFrames], [1, focus.zoom], {
    easing: Easing.inOut(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp',
  });
  return (
    <OffthreadVideo src={staticFile(`demo/${id}.mp4`)} muted style={{
      width: 1280, height: VIDEO_HEIGHT,
      transform: `scale(${scale})`, transformOrigin: `${focus.x}% ${focus.y}%`,
      opacity: fadeFrames > 0 ? Math.min(1, frame / fadeFrames) : 1,
    }} />
  );
};

const Band: React.FC<{ components: Component[]; cues: Cue[]; titleFrames: number }> = ({ components, cues, titleFrames }) => {
  const frame = useCurrentFrame();
  const absolute = frame + titleFrames;
  const index = cues.findIndex((c) => absolute >= c.start && absolute < c.end);
  const cue = cues[index];
  const component = components[index];
  let speed = 1;
  if (component) {
    let end = component.from + component.openFrames;
    for (const piece of component.pieces) {
      if (frame >= end && frame < end + piece.frames) speed = piece.speed;
      end += piece.frames;
    }
  }
  const mark = speedMark(speed);
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = line.current;
    if (el && el.scrollHeight > el.clientHeight + 1) {
      cancelRender(new Error(`The caption "${cue?.text}" does not fit in the caption band.`));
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
      {component ? (
        <span style={{
          flexShrink: 0, fontFamily: T.mono, fontSize: 18, fontWeight: 700,
          color: T.t1, border: `1px solid ${T.border}`, borderRadius: 6, padding: '5px 12px',
        }}>
          {component.name}
        </span>
      ) : null}
      <p
        ref={line}
        style={{
          flex: 1, margin: 0, minWidth: 0, maxHeight: 76, overflow: 'hidden',
          fontFamily: T.sans, fontSize: CAPTION_PX, fontWeight: 500, lineHeight: 1.25,
          letterSpacing: '-0.01em', color: T.t1,
        }}
      >
        {cue?.text ?? ''}
      </p>
      <div style={{ width: 90, flexShrink: 0, textAlign: 'right' }}>
      {mark ? (
        <span
          aria-label={mark === '>1' ? 'Slightly sped up' : `${mark} times speed`}
          style={{
            fontFamily: T.mono, fontSize: 22, fontWeight: 700, color: T.amber,
            border: `1.5px solid ${T.amber}`, borderRadius: 6, padding: '3px 12px', letterSpacing: '0.02em',
          }}
        >
          {mark}x
        </span>
      ) : null}
      </div>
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

const TitleCard: React.FC = () => (
  <AbsoluteFill style={{ background: T.bg, alignItems: 'center', justifyContent: 'center', gap: 24 }}>
    <Mark size={64} />
    <h1 style={{ margin: 0, fontSize: 46, fontWeight: 600, letterSpacing: '-0.02em', color: T.t1 }}>
      Simulate a what-if with Paracosm
    </h1>
  </AbsoluteFill>
);

const EndCard: React.FC = () => {
  const rows: Array<[string, string]> = [
    ['TRY IT', 'paracosm.agentos.sh'],
    ['SOURCE', 'github.com/framerslab/paracosm'],
    ['INSTALL', 'npm install paracosm'],
  ];
  return (
    <AbsoluteFill style={{ background: T.bg, alignItems: 'center', justifyContent: 'center' }}>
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
