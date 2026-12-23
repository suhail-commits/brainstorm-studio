import type { CSSProperties } from "react";
import { processStoryFrame, PROCESS_ACCENTS, PROCESS_LETTERS, PROCESS_WORDS, RESEARCH_PATHS } from "../../lib/landing/process-story";

const accent = (index: number): CSSProperties => ({ "--process-accent": PROCESS_ACCENTS[index % PROCESS_ACCENTS.length] } as CSSProperties);

/** Typography and routes are decorative; the three real captions carry the accessible explanation. */
export function ProcessGraphic({ progress = 0, shared = false }: { progress?: number; shared?: boolean }) {
  const frame = processStoryFrame(progress);
  return <div className="process-motion-scene" data-process-graphic={shared ? "shared" : "static"} aria-hidden="true">
    <div className="process-field" style={{ opacity: frame.field }} />
    <div className="process-halo"><div className="process-halo-idle"><i /><i /><i /></div></div>
    <svg className="process-routes" viewBox="0 0 1000 600" preserveAspectRatio="none">
      {frame.routes.map((route, index) => <g key={RESEARCH_PATHS[index]!.label} data-process-route={index} style={{ ...accent(index), opacity: route.lineOpacity }}>
        <path className="process-route-line" d={route.path} pathLength="1" style={{ strokeDashoffset: 1 - route.draw }} />
        <path className="process-route-pulse" d={route.path} pathLength="1" />
      </g>)}
    </svg>
    <div className="process-sentence">{PROCESS_WORDS.map((word, index) => <span key={word} data-process-word={index} style={{ opacity: frame.sentence[index] }}>{word}{index < 3 ? " " : ""}</span>)}</div>
    <div className="process-core" style={{ opacity: frame.core.opacity, transform: `translate(-50%, -50%) scale(${frame.core.scale})` }}>
      <div className="process-core-idle"><span className="process-hover-target" data-process-hover="core" style={accent(0)}>
        {PROCESS_LETTERS.map((letter, index) => { const pose = frame.letters[index]!; return <span className="process-idea-letter" key={index} data-process-letter={index}
          style={{ transform: `translate(${pose.x}px, ${pose.y}px) rotate(${pose.rotation}deg)` }}>{letter}</span>; })}
      </span></div>
    </div>
    {frame.routes.map((route, index) => <div className="process-research-position" key={RESEARCH_PATHS[index]!.label} data-process-label={index}
      style={{ left: `${route.x / 10}%`, top: `${route.y / 6}%`, opacity: route.opacity }}>
      <div className="process-label-idle" style={{ animationDelay: `${index * -.7}s` }}><span className="process-hover-target" data-process-hover={index} style={accent(index)}>
        <i className="process-label-point" />{RESEARCH_PATHS[index]!.label}
      </span></div>
    </div>)}
    {["Findings", "Challenges"].map((label, index) => <div key={label} className={`process-result is-${index === 0 ? "findings" : "challenges"}`} data-process-result={index}
      style={{ opacity: frame.results[index]!.opacity, transform: `translate(-50%, -50%) translateY(${frame.results[index]!.y}px)` }}>
      <div className="process-result-idle"><span className="process-result-orbit"><i /><i /><i /></span>
        <span className="process-hover-target" data-process-hover={`result-${index}`} style={accent(index + 3)}>{label}</span>
      </div>
    </div>)}
  </div>;
}
