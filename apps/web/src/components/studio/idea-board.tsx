"use client";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { MapCard } from "@/lib/workspace/idea-map";
import { captureMapPointer, centerMapCamera, fitMapCamera, mapConnectionActive, mapPositionId, resizeMapCamera } from "@/lib/workspace/workspace-layout";
import { researchSourceLabel } from "./research-summary";

export function IdeaBoard({ cards, positions, onPosition, onSelect, rightInset = 0 }: {
  cards: MapCard[]; positions: Record<string, { x: number; y: number }>;
  onPosition: (id: string, point: { x: number; y: number }) => void; onSelect: (card: MapCard) => void;
  rightInset?: number;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [camera, setCamera] = useState({ x: 0, y: 0, zoom: 1 });
  const [dragged, setDragged] = useState<Record<string, { x: number; y: number }>>({});
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const suppressClick = useRef(0);
  const grab = useRef<{ id?: string; fromX: number; fromY: number; x: number; y: number; distance: number } | null>(null);
  const positioned = cards.map((card) => ({ ...card, ...(dragged[card.id] ?? positions[mapPositionId(card.id)]) }));
  const centerRef = useRef({ x: 0, y: 0 });
  centerRef.current = positioned.find((card) => card.id === "description") ?? { x: 0, y: 0 };
  const insetRef = useRef(rightInset); insetRef.current = rightInset;
  const previousSize = useRef<{ width: number; height: number } | null>(null);
  const fit = useCallback(() => {
    const box = viewport.current?.getBoundingClientRect(); if (!box || !box.width || !box.height) return;
    const points = cards.map((card) => ({ ...card, ...(dragged[card.id] ?? positions[mapPositionId(card.id)]) }));
    setCamera(fitMapCamera(points, box, rightInset));
  }, [cards, positions, dragged, rightInset]);
  const measure = useCallback(() => {
    const box = viewport.current?.getBoundingClientRect(); if (!box || !box.width || !box.height) return;
    const next = { width: Math.max(1, box.width - Math.max(0, insetRef.current)), height: box.height };
    const previous = previousSize.current; previousSize.current = next;
    setCamera((old) => previous ? resizeMapCamera(old, previous, next) : centerMapCamera(centerRef.current, box, insetRef.current));
  }, []);
  useLayoutEffect(() => { measure(); }, [measure, rightInset]);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(measure);
    if (viewport.current) observer.observe(viewport.current);
    return () => observer.disconnect();
  }, [measure]);
  const pointerDown = (event: React.PointerEvent<HTMLDivElement>, card?: MapCard) => {
    if (event.button !== 0 || (!card && (event.target as HTMLElement).closest("button"))) return;
    event.stopPropagation(); captureMapPointer(event.target as Element, event.currentTarget, Boolean(card), event.pointerId);
    grab.current = { id: card?.id, fromX: event.clientX, fromY: event.clientY,
      x: card?.x ?? camera.x, y: card?.y ?? camera.y, distance: 0 };
  };
  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    const current = grab.current; if (!current) return;
    const dx = event.clientX - current.fromX, dy = event.clientY - current.fromY;
    current.distance = Math.hypot(dx, dy);
    if (current.distance < 4) return;
    setDragging(true);
    if (current.id) setDragged((previous) => ({ ...previous, [current.id!]: { x: current.x + dx / camera.zoom, y: current.y + dy / camera.zoom } }));
    else setCamera((previous) => ({ ...previous, x: current.x + dx, y: current.y + dy }));
  };
  const up = () => {
    const current = grab.current; grab.current = null; setDragging(false);
    if (current && current.distance >= 4) {
      suppressClick.current = Date.now() + 120;
      if (current.id && dragged[current.id]) onPosition(current.id, dragged[current.id]!);
    }
  };
  const zoomBy = (factor: number) => {
    const box = viewport.current?.getBoundingClientRect(); if (!box) return;
    const centerX = Math.max(1, box.width - rightInset) / 2;
    setCamera((old) => { const zoom = Math.max(.1, Math.min(1.8, old.zoom * factor)), ratio = zoom / old.zoom;
      return { zoom, x: centerX - (centerX - old.x) * ratio, y: box.height / 2 - (box.height / 2 - old.y) * ratio }; });
  };
  const center = positioned.find((card) => card.id === "description")!;
  return <div className={`studio-board ${dragging ? "is-dragging" : ""}`} ref={viewport}
    role="region" tabIndex={0} aria-label="Your idea map" onPointerDown={pointerDown} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
    onKeyDown={(event) => {
      if (event.target !== event.currentTarget || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      event.preventDefault();
      setCamera((old) => ({ ...old, x: old.x + (event.key === "ArrowLeft" ? 40 : event.key === "ArrowRight" ? -40 : 0), y: old.y + (event.key === "ArrowUp" ? 40 : event.key === "ArrowDown" ? -40 : 0) }));
    }}>
    <div className="studio-board-world" style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})` }}>
      <svg className="studio-board-edges" width="2400" height="1800" viewBox="-600 -400 2400 1800" aria-hidden="true">
        {positioned.filter((card) => card.id !== center.id).map((card) => {
          const parent = positioned.find((item) => item.id === card.parentId) ?? center;
          return <path key={card.id} className={`is-${card.kind} ${card.addressed ? "is-addressed" : ""} ${mapConnectionActive(card.id, parent.id, hovered ?? focused) ? "is-active" : ""}`}
            d={`M ${parent.x} ${parent.y} C ${parent.x} ${(parent.y + card.y) / 2}, ${card.x} ${(parent.y + card.y) / 2}, ${card.x} ${card.y}`} />;
        })}
      </svg>
      {positioned.map((card) => <div key={card.id} className={`studio-map-node is-${card.kind} ${card.id === "description" ? "is-core" : ""} ${card.addressed ? "is-addressed" : ""}`}
        style={{ left: card.x, top: card.y }} onPointerDown={(event) => pointerDown(event, card)}>
        <button type="button" onMouseEnter={() => setHovered(card.id)} onMouseLeave={() => setHovered(null)}
          onFocus={() => { setHovered(null); setFocused(card.id); }} onBlur={() => setFocused(null)} onClick={() => { if (Date.now() > suppressClick.current) onSelect(card); }}>
          <span className="studio-node-type">{card.addressed ? "Addressed by you" : card.kind === "idea" ? "Idea" : card.kind === "blocker" ? "⚠ Blocker" : card.kind === "concern" ? "? Needs checking" : card.kind === "finding" ? "Finding" : card.count ? `${card.count} checked ${card.count === 1 ? "finding" : "findings"}` : "Research"}</span>
          <span className="studio-node-label"><span className="studio-node-dot" />{card.label}</span>
          <span className="studio-node-text">{card.text || "A rough idea is enough."}</span>
          {card.source ? <span className="studio-node-source">{researchSourceLabel(card.source)}</span> : null}
          <span className="studio-node-action">{card.kind !== "idea" ? card.insight ? "View evidence ↗" : "Explore findings ↗" : card.text ? "Edit or discuss ↗" : "Start in the conversation →"}</span>
        </button>
      </div>)}
    </div>
    <div className="studio-board-controls" onPointerDown={(event) => event.stopPropagation()}>
      <button type="button" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.2)}>−</button>
      <span>{Math.round(camera.zoom * 100)}%</span>
      <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1.2)}>+</button>
      <button type="button" onClick={fit}>Fit</button>
    </div>
  </div>;
}
