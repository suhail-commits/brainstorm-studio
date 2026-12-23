"use client";

import { useEffect, useRef, useState } from "react";
import { DOG_DOSSIER, DOG_VALIDATION } from "../../fixtures/sample";
import { DEMO_MESSAGES, DEMO_STEPS, DEMO_STAGE_POSES, workspaceDemoFindings, workspaceDemoFrame, type DemoFinding, type DemoFindingId } from "../../lib/landing/workspace-demo-story";
import { usePrefersReducedMotion } from "../../lib/landing/motion";
import "./workspace-demo.css";
import { scrollStoryFrame } from "../../lib/landing/scroll-story";

const FINDINGS = workspaceDemoFindings(DOG_VALIDATION, DOG_DOSSIER);
const IDEA_NODES = [
  { id: "idea", label: "Dog-walking app", text: DEMO_MESSAGES[0].text, x: 300, y: 220 },
  { id: "customer", label: "Busy dog owners", text: "Regular walks while they work.", x: 300, y: 65 },
] as const;
const EDGES = [
  { id: "customer", path: "M300 220 C300 160 300 125 300 65" },
  { id: "competition", path: "M300 220 C215 220 200 240 105 240" },
  { id: "customers", path: "M300 65 C420 65 395 155 510 155" },
  { id: "trust", path: "M300 220 C300 320 510 285 510 365" },
] as const;

function DemoEvidence({ finding }: { finding: DemoFinding }) {
  return <>
    <p className="demo-detail-note">Illustrative sample · Not live research</p>
    <p className="demo-detail-explanation">{finding.explanation}</p>
    <h4>Sample evidence</h4>
    {finding.evidence.map((item) => <blockquote key={item.id}><p>“{item.quote}”</p><cite>{item.label}</cite></blockquote>)}
    {finding.id === "trust" ? <p className="demo-detail-note">A concern to investigate, not a confirmed blocker.</p> : null}
  </>;
}

/** A local presentation of the workspace, without its live hooks or requests. */
export function Investigation() {
  const sectionRef = useRef<HTMLElement>(null), headingRef = useRef<HTMLHeadingElement>(null);
  const detailRef = useRef<HTMLElement>(null);
  const ready = useRef(true), selectedRef = useRef<DemoFindingId | null>(null);
  const returnFocusRef = useRef<DemoFindingId | null>(null);
  const [phase, setPhase] = useState(4);
  const [explorable, setExplorable] = useState(true);
  const [selected, setSelected] = useState<DemoFindingId | null>(null);
  const reduced = usePrefersReducedMotion();
  const finding = FINDINGS.find((item) => item.id === selected);
  const automaticFinding = FINDINGS.find((item) => item.id === "trust");

  const close = () => {
    returnFocusRef.current = selectedRef.current;
    selectedRef.current = null; setSelected(null);
  };
  useEffect(() => {
    if (selected) detailRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    else if (returnFocusRef.current) {
      const id = returnFocusRef.current; returnFocusRef.current = null;
      // React has now removed inert from the map, so its card can receive focus.
      if (ready.current) sectionRef.current?.querySelector<HTMLButtonElement>(`[data-demo-open="${id}"]`)?.focus();
      else headingRef.current?.focus({ preventScroll: true });
    }
  }, [selected]);
  useEffect(() => {
    const root = sectionRef.current;
    if (!root || reduced || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => { root.dataset.entered = String(Boolean(entry?.isIntersecting)); }, { threshold: .1 });
    observer.observe(root);
    return () => { observer.disconnect(); delete root.dataset.entered; };
  }, [reduced]);

  useEffect(() => {
    const root = sectionRef.current;
    if (!root) return;
    if (reduced) { ready.current = true; setPhase(4); setExplorable(true); return; }
    let cancelled = false;
    let media: { revert: () => void } | undefined;
    const nodes = Array.from(root.querySelectorAll<HTMLElement>("[data-demo-node]"));
    const messages = Array.from(root.querySelectorAll<HTMLElement>("[data-demo-message]"));
    const edges = Array.from(root.querySelectorAll<SVGPathElement>("[data-demo-edge]"));
    const camera = root.querySelector<HTMLElement>(".demo-map-camera");
    const cursor = root.querySelector<SVGElement>(".demo-cursor");
    const detail = root.querySelector<HTMLElement>(".demo-auto-detail");
    const chat = root.querySelector<HTMLElement>(".demo-chat-messages");
    const paint = (progress: number) => {
      const frame = workspaceDemoFrame(progress);
      if (!frame.interactive && ready.current && root.contains(document.activeElement)) headingRef.current?.focus({ preventScroll: true });
      if (ready.current !== frame.interactive && !cancelled) setExplorable(frame.interactive);
      ready.current = frame.interactive;
      if (!frame.interactive && selectedRef.current) { selectedRef.current = null; setSelected(null); }
      nodes.forEach((node) => {
        const id = node.dataset.demoNode as keyof typeof frame.nodes;
        const amount = frame.nodes[id] ?? 1;
        node.style.opacity = String(amount);
        node.style.transform = `translate(-50%, -50%) translateY(${12 * (1 - amount)}px)`;
        node.inert = !frame.interactive;
        node.setAttribute("aria-hidden", String(amount < 1));
        node.dataset.highlight = String(id === "trust" && frame.highlight);
      });
      messages.forEach((message, index) => {
        const amount = frame.messages[index] ?? 1;
        message.style.opacity = String(amount);
        message.style.transform = `translateY(${10 * (1 - amount)}px)`;
        message.inert = amount < 1;
        message.setAttribute("aria-hidden", String(amount < 1));
      });
      if (chat) chat.scrollTop = Math.max(0, chat.scrollHeight - chat.clientHeight) * (frame.messages[3] ?? 0);
      edges.forEach((edge) => {
        const amount = frame.nodes[edge.dataset.demoEdge as keyof typeof frame.nodes] ?? 1;
        edge.style.strokeDashoffset = String(1 - amount); edge.style.opacity = String(amount);
      });
      if (camera) camera.style.transform = `translate(${frame.camera.x}px, ${frame.camera.y}px) scale(${frame.camera.scale})`;
      if (cursor) {
        cursor.style.opacity = String(frame.cursor.opacity);
        cursor.style.left = `${frame.cursor.x / 620 * 100}%`;
        cursor.style.top = `${frame.cursor.y / 450 * 100}%`;
      }
      if (detail) { detail.style.opacity = String(frame.detail); detail.style.transform = `translateY(${10 * (1 - frame.detail)}px)`; }
    };
    const restore = () => {
      delete root.dataset.animated;
      paint(1); if (!cancelled) setPhase(4);
      [...nodes, ...messages].forEach((element) => { element.style.removeProperty("opacity"); element.style.removeProperty("transform"); element.removeAttribute("aria-hidden"); element.inert = false; });
      edges.forEach((edge) => { edge.style.removeProperty("opacity"); edge.style.removeProperty("stroke-dashoffset"); });
      camera?.style.removeProperty("transform");
    };
    void (async () => {
      try {
        const [{ default: gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger"), document.fonts.ready]);
        if (cancelled) return;
        gsap.registerPlugin(ScrollTrigger);
        const mm = gsap.matchMedia(root); media = mm;
        mm.add("(min-width: 1024px) and (min-height: 650px) and (prefers-reduced-motion: no-preference)", () => {
          root.dataset.animated = "true";
          let activeStage = -1;
          const render = (scroll: number) => {
            const frame = scrollStoryFrame(scroll, DEMO_STAGE_POSES);
            paint(frame.progress);
            if (activeStage !== frame.stage && !cancelled) {
              activeStage = frame.stage; setPhase(frame.stage);
            }
          };
          const trigger = ScrollTrigger.create({
            trigger: root, start: "top top", end: () => `+=${Math.max(1, root.offsetHeight - (root.querySelector<HTMLElement>(".example-stage")?.offsetHeight ?? 0))}`,
            invalidateOnRefresh: true,
            onUpdate: (self) => render(self.progress),
            onRefresh: (self) => render(self.progress),
          });
          render(trigger.progress);
          const refresh = requestAnimationFrame(() => ScrollTrigger.refresh());
          return () => { cancelAnimationFrame(refresh); trigger.kill(); restore(); };
        });
      } catch { media?.revert(); restore(); }
    })();
    return () => { cancelled = true; media?.revert(); restore(); };
  }, [reduced]);

  return <section id="example" ref={sectionRef} className="landing-example relative scroll-mt-24" aria-labelledby="workspace-demo-heading"
    onKeyDown={(event) => { if (event.key === "Escape" && selectedRef.current) { event.stopPropagation(); close(); } }}>
    <div className="example-stage"><div className="workspace-demo-content">
      <header className="workspace-demo-heading"><h2 ref={headingRef} id="workspace-demo-heading" tabIndex={-1} className="text-headline">Inside the workspace</h2></header>
      <div className="workspace-demo-frame">
        <div className="demo-topbar"><span className="demo-brand">Brainstorm Studio</span><span className="demo-project">Dog-walking app</span><span className="demo-badge"><i />Demo</span></div>
        <div className="demo-body">
          <div className="demo-map" aria-label="Example idea map" inert={Boolean(finding)}>
            <span className="demo-map-label">Idea map</span>
            <div className="demo-map-camera"><div className="demo-map-scene">
              <svg className="demo-map-edges" viewBox="0 0 620 450" preserveAspectRatio="none" aria-hidden="true">
                {EDGES.filter((edge) => edge.id === "customer" || FINDINGS.some((item) => item.id === edge.id)).map((edge) => <path key={edge.id} data-demo-edge={edge.id} d={edge.path} pathLength="1" />)}
              </svg>
              {IDEA_NODES.map((node) => <div key={node.id} data-demo-node={node.id} className={`demo-map-node is-idea ${node.id === "idea" ? "is-core" : ""}`} style={{ left: `${node.x / 620 * 100}%`, top: `${node.y / 450 * 100}%` }}>
                <span className="demo-node-type">Your idea</span><h3>{node.label}</h3><p>{node.text}</p>
              </div>)}
              {FINDINGS.map((node) => <div key={node.id} data-demo-node={node.id} className={`demo-map-node is-${node.id === "trust" ? "concern" : "research"}`} style={{ left: `${node.x / 620 * 100}%`, top: `${node.y / 450 * 100}%` }}>
                <button type="button" data-demo-open={node.id} aria-expanded={selected === node.id} aria-controls="demo-finding-details"
                  onClick={() => { if (ready.current) { selectedRef.current = node.id; setSelected(node.id); } }}>
                  <span className="demo-node-type">{node.id === "trust" ? "? Needs checking" : "Sample finding"}</span><h3>{node.label}</h3><p>{node.text}</p><span className="demo-node-action">View finding +</span>
                </button>
              </div>)}
              <svg className="demo-cursor" viewBox="0 0 28 34" aria-hidden="true"><path d="M3 2L4 26L10 20L16 31L21 28L15 18L25 17Z" fill="#111" stroke="#fff" strokeWidth="2" /></svg>
            </div></div>
          </div>
          <aside className="demo-chat" aria-label="Example conversation">
            <header><span className="demo-chat-dot" />Conversation<span>Demo</span></header>
            <div className="demo-chat-messages" role="region" aria-label="Sample chat messages" tabIndex={0}>{DEMO_MESSAGES.map((message, index) => <div key={index} data-demo-message={index} className={`demo-message ${message.role === "You" ? "is-user" : "is-assistant"}`}>
              <span>{message.role}</span><p>{message.text}</p>
            </div>)}</div>
            <div className="demo-composer" aria-hidden="true"><span>Discuss your idea</span><span>↑</span></div>
          </aside>
          {automaticFinding ? <div className="demo-detail demo-auto-detail" aria-hidden="true" inert>
            <div className="demo-detail-heading"><h3>{automaticFinding.label}</h3><span>×</span></div><DemoEvidence finding={automaticFinding} />
          </div> : null}
          {finding ? <section ref={detailRef} id="demo-finding-details" className="demo-detail demo-manual-detail" aria-labelledby="demo-detail-title" data-lenis-prevent>
            <div className="demo-detail-heading"><h3 id="demo-detail-title">{finding.label}</h3><button type="button" aria-label="Close finding" onClick={close}>×</button></div>
            <DemoEvidence finding={finding} />
          </section> : null}
        </div>
      </div>
      <div className="demo-story"><ol className="demo-stage-captions" aria-label="Workspace demo stages">{DEMO_STEPS.map((step, index) => <li key={step.title} aria-current={Math.min(phase, 3) === index ? "step" : undefined}>
        <span className="demo-stage-number">0{index + 1}</span><h3>{step.title}</h3>
      </li>)}</ol><p className="demo-explore-hint">{explorable ? "Explore a card" : ""}</p></div>
    </div></div>
  </section>;
}
