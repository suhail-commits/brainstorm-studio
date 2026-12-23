"use client";
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { CARD_LABEL, WorkspaceIdea, sameWorkspaceIdea, groupResearch, interviewProgress, isActiveRun, type IdeaCardKey, type WorkspaceRun, type WorkspaceMessage } from "@brainstorm/shared";
import { ideaMap, AREA_LABEL, researchOutdated, type MapCard } from "@/lib/workspace/idea-map";
import { CHAT_CARD_GAP, CHAT_CARD_MAX, CHAT_CARD_MIN, CHAT_CARD_RIGHT, clampChatWidth, mapPositionId } from "@/lib/workspace/workspace-layout";
import { IdeaBoard } from "./idea-board";
import { InsightDetails } from "./insight-details";
import { ResearchTopicDetails } from "./research-topic-details";
import { useWorkspace } from "./use-workspace";
import "./workspace.css";

const EMPTY_IDEA = WorkspaceIdea.parse({});
function Dialog({ title, children, onClose, className = "" }: { title: string; children: ReactNode; onClose: () => void; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null), titleId = useId();
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className={`studio-dialog ${className}`} aria-labelledby={titleId} onClose={onClose}
    onClick={(event) => { if (event.target === event.currentTarget) ref.current?.close(); }}>
    <div className="studio-dialog-heading"><h2 id={titleId}>{title}</h2><button type="button" aria-label="Close" onClick={() => ref.current?.close()}>×</button></div>
    {children}
  </dialog>;
}
function SourceLinks({ message }: { message: WorkspaceMessage }) {
  return message.citations.length ? <div className="studio-source-links">{message.citations.map((source, index) =>
    <a key={source.id} href={source.url} target="_blank" rel="noreferrer" title={source.quote}>{index + 1}. {new URL(source.url).hostname.replace(/^www\./, "")}</a>)}</div> : null;
}
function ProgressCard({ run, onStop }: { run: WorkspaceRun; onStop: () => void }) {
  const active = isActiveRun(run);
  return <div className={`studio-progress ${active ? "is-active" : ""}`}>
    <div className="studio-progress-heading"><span className="studio-progress-dot" /><strong>{run.mode === "focused" ? "Focused research" : "Market research"}</strong></div>
    {run.focus && run.mode === "focused" ? <p className="studio-progress-focus">{run.focus}</p> : null}
    <p role="status">{run.stage}</p>
    <div className="studio-progress-bottom"><span>{run.progress ? `${run.progress.findings.length} checked findings` : "Your conversation stays open"}</span>
      {active ? <button type="button" disabled={run.cancelRequested} onClick={onStop}>{run.cancelRequested ? "Stopping…" : "Stop"}</button> : null}</div>
    {active ? <small>You can leave this page. Research continues in the background.</small> : null}
    {run.error ? <p className="studio-inline-error">{run.error}</p> : null}
  </div>;
}

export function StudioWorkspace() {
  const studio = useWorkspace();
  const workspace = studio.data?.workspace, runs = studio.data?.runs ?? [];
  const idea = workspace?.idea ?? EMPTY_IDEA;
  const [historyOpen, setHistoryOpen] = useState(false);
  const [mobileView, setMobileView] = useState<"map" | "chat">("chat");
  const previousHistoryOpen = useRef(false);
  const historyTrigger = useRef<HTMLButtonElement>(null);
  const historyClose = useRef<HTMLButtonElement>(null);
  const [selected, setSelected] = useState<MapCard | null>(null);
  const [editValue, setEditValue] = useState("");
  const [savingCard, setSavingCard] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [starting, setStarting] = useState(false);
  const [summaryBusy, setSummaryBusy] = useState(false);
  const [summaryErrorId, setSummaryErrorId] = useState<string | null>(null);
  const summaryRequests = useRef(new Set<string>());
  const [ideaSummaryBusy, setIdeaSummaryBusy] = useState(false);
  const [ideaSummaryError, setIdeaSummaryError] = useState(false);
  const ideaSummaryRequests = useRef(new Set<string>());
  const [draft, setDraft] = useState("");
  const [titleDraft, setTitleDraft] = useState("");
  const [pendingText, setPendingText] = useState("");
  const [selectedContext, setSelectedContext] = useState<IdeaCardKey | undefined>();
  const [newMessages, setNewMessages] = useState(false);
  const [chatWidth, setChatWidth] = useState<number | null>(null);
  const [chatLayout, setChatLayout] = useState({ width: 0, maximum: CHAT_CARD_MAX, rightInset: 0 });
  const input = useRef<HTMLTextAreaElement>(null), chatScroll = useRef<HTMLDivElement>(null), split = useRef<HTMLDivElement>(null);
  const chatCard = useRef<HTMLElement>(null);
  const stick = useRef(true), resizing = useRef(false);
  const currentRun = runs.find((run) => run.status === "running") ?? runs.find((run) => run.status === "queued") ?? runs[0];
  const reportRun = runs.find((run) => run.revision === workspace?.revision && (run.result || run.progress)) ?? runs.find((run) => run.result || run.progress);
  const mapRun = isActiveRunSafe(currentRun) ? currentRun : reportRun;
  const summaryStale = mapRun?.topicSummaryState?.status === "running" && Date.now() - Date.parse(mapRun.topicSummaryState.startedAt) >= 50_000;
  const summaryIncomplete = mapRun?.topicSummaryState?.status === "ready" && groupResearch(mapRun.result?.dossier.research ?? mapRun.progress)
    .some((group) => group.findings.length && !mapRun.topicSummaryState?.summaries.some((summary) => summary.topic === group.id));
  const presentation = workspace?.ideaPresentation;
  const presentationMatches = Boolean(presentation && sameWorkspaceIdea(presentation.source, idea));
  const ideaSummaryStale = Boolean(presentationMatches && presentation?.status === "running" && Date.now() - Date.parse(presentation.startedAt) >= 50_000);
  const ideaVersion = JSON.stringify(idea);
  const cards = ideaMap(idea, mapRun, workspace?.insightResolutions, presentationMatches ? presentation?.summaries : undefined, workspace?.positions);
  const messages = workspace?.messages ?? [];
  const progress = workspace ? interviewProgress(workspace, runs.length > 0) : null;
  const reviewing = Boolean(progress?.reviewing);
  const interviewClosed = Boolean(progress?.closed);

  useLayoutEffect(() => {
    const surface = split.current, card = chatCard.current;
    if (!surface || !card) return;
    const mobile = window.matchMedia("(max-width: 900px)");
    const measure = () => {
      const width = card.getBoundingClientRect().width;
      const maximum = clampChatWidth(CHAT_CARD_MAX, surface.getBoundingClientRect().width);
      const rightInset = mobile.matches ? 0 : width + CHAT_CARD_RIGHT + CHAT_CARD_GAP;
      setChatLayout((previous) => previous.width === width && previous.maximum === maximum && previous.rightInset === rightInset
        ? previous : { width, maximum, rightInset });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(surface); observer.observe(card);
    mobile.addEventListener("change", measure);
    return () => { observer.disconnect(); mobile.removeEventListener("change", measure); };
  }, []);

  useEffect(() => {
    setSelected(null); setDraft(""); setSelectedContext(undefined); setNewMessages(false); stick.current = true;
  }, [workspace?.id]);
  useEffect(() => { setTitleDraft(workspace?.title ?? ""); }, [workspace?.id, workspace?.title]);
  useEffect(() => { setSelected(null); }, [mapRun?.id]);
  useEffect(() => {
    if (!workspace || !mapRun || isActiveRun(mapRun) || mapRun.topicSummaryState || summaryRequests.current.has(mapRun.id)) return;
    const report = mapRun.result?.dossier.research ?? mapRun.progress;
    if (!report?.findings.length) return;
    summaryRequests.current.add(mapRun.id); setSummaryBusy(true);
    void studio.mutate(`/api/workspaces/${workspace.id}/runs/${mapRun.id}/summaries`, "POST", {}).then((okay) => {
      if (!okay) setSummaryErrorId(mapRun.id);
    }).finally(() => setSummaryBusy(false));
  }, [workspace?.id, mapRun?.id, mapRun?.status, mapRun?.topicSummaryState?.status]);
  useEffect(() => {
    if (!workspace || workspace.pendingMessage || !Object.values(idea).some((value) => value.trim()) || presentationMatches) return;
    const requestId = `${workspace.id}:${ideaVersion}`;
    if (ideaSummaryRequests.current.has(requestId)) return;
    ideaSummaryRequests.current.add(requestId); setIdeaSummaryBusy(true); setIdeaSummaryError(false);
    void studio.mutate(`/api/workspaces/${workspace.id}/idea-summaries`, "POST", {}).then((okay) => {
      if (!okay) setIdeaSummaryError(true);
    }).finally(() => setIdeaSummaryBusy(false));
  }, [workspace?.id, workspace?.pendingMessage, ideaVersion, presentationMatches]);
  useEffect(() => {
    const el = chatScroll.current; if (!el) return;
    if (stick.current) { el.scrollTop = el.scrollHeight; setNewMessages(false); }
    else setNewMessages(true);
  }, [messages.length, studio.busy, runs.map((run) => `${run.id}:${run.stage}:${run.progress?.findings.length}`).join("|")]);
  useEffect(() => {
    if (input.current) { input.current.style.height = "auto"; input.current.style.height = `${Math.min(150, input.current.scrollHeight)}px`; }
  }, [draft]);
  useEffect(() => {
    if (historyOpen && !previousHistoryOpen.current) historyClose.current?.focus();
    if (!historyOpen && previousHistoryOpen.current) historyTrigger.current?.focus({ preventScroll: true });
    previousHistoryOpen.current = historyOpen;
  }, [historyOpen]);

  const selectCard = (card: MapCard) => {
    if (card.id === "description" && !idea.description && !interviewClosed) { setMobileView("chat"); window.setTimeout(() => input.current?.focus(), 0); return; }
    setSelected(card); setEditValue(card.key ? idea[card.key] : card.text);
  };
  const editSummary = (key: IdeaCardKey) => {
    setConfirming(false);
    setSelected(cards.find((card) => card.key === key) ?? { id: key, key, label: CARD_LABEL[key], text: idea[key], kind: "idea", x: 0, y: 0 });
    setEditValue(idea[key]);
  };
  const discuss = (label: string, key?: IdeaCardKey, quote?: string) => {
    setMobileView("chat"); setSelected(null); setSelectedContext(key); setDraft(quote ? `Can you explain this finding? “${quote.slice(0, 900)}”` : `Let’s discuss ${label.toLowerCase()}.`);
    if (key) {
      const match = [...(chatScroll.current?.querySelectorAll<HTMLElement>("[data-card]") ?? [])].reverse().find((element) => element.dataset.card === key);
      if (match) { stick.current = false; match.scrollIntoView({ block: "center" }); }
    }
    window.setTimeout(() => input.current?.focus(), 0);
  };
  const send = async () => {
    const text = draft.trim(); if (!text || studio.busy || studio.loading || interviewClosed) return;
    setPendingText(text); setDraft(""); stick.current = true;
    const okay = await studio.send(text, selectedContext);
    if (!okay) setDraft(text);
    setPendingText(""); setSelectedContext(undefined); input.current?.focus();
  };
  const begin = async () => {
    if (!workspace) return;
    setStarting(true);
    const okay = await studio.mutate(`/api/workspaces/${workspace.id}/runs`, "POST", {
      id: crypto.randomUUID(), revision: workspace.revision, mode: "full", focus: "",
    });
    setStarting(false); if (okay) { setConfirming(false); stick.current = true; }
  };
  const newIdea = () => { if (studio.busy) return; studio.newIdea(); setHistoryOpen(false); setDraft(""); input.current?.focus(); };
  const openReport = (runId: string) => { if (workspace) window.location.href = `/workspace/report?idea=${encodeURIComponent(workspace.id)}&run=${encodeURIComponent(runId)}`; };
  const resize = (clientX: number) => {
    const box = split.current?.getBoundingClientRect(); if (!box) return;
    setChatWidth(clampChatWidth(box.right - CHAT_CARD_RIGHT - clientX, box.width));
  };
  const rows = [
    ...messages.map((message) => ({ type: "message" as const, at: message.createdAt, id: message.id, message })),
    ...runs.map((run) => ({ type: "run" as const, at: run.createdAt, id: run.id, run })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  return <div className={`studio-workspace ${historyOpen ? "is-history-open" : ""}`}>
    <header className="studio-topbar">
      <a href="/#top" className="studio-brand">Brainstorm Studio</a>
      <div className="studio-project-name">{workspace ? <input key={workspace.id} aria-label="Idea title" value={titleDraft} onChange={(event) => setTitleDraft(event.target.value)} maxLength={100}
        onBlur={(event) => { if (event.target.value.trim() && event.target.value.trim() !== workspace.title) void studio.mutate(`/api/workspaces/${workspace.id}`, "PATCH", { title: event.target.value }); }}
        onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} /> : <span>New idea</span>}
        {workspace ? <span className="studio-save-status">{studio.busy ? "Thinking…" : "Saved"}</span> : null}</div>
      <div className="studio-topbar-actions">
      {mapRun && !isActiveRun(mapRun) && (mapRun.progress || mapRun.result) ? <button type="button" className="studio-history-trigger" onClick={() => openReport(mapRun.id)}>Download report ↗</button> : null}
      <button ref={historyTrigger} type="button" className="studio-history-trigger" aria-controls="studio-history" aria-expanded={historyOpen} onClick={() => setHistoryOpen((open) => !open)}>
        <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="2.5" y="3" width="15" height="14" rx="3" stroke="currentColor" /><path d="M7 3v14" stroke="currentColor" /></svg>
        Your ideas
      </button>
      </div>
    </header>

    {studio.configured === false ? <div className="studio-setup-notice" role="status">Saved workspaces aren’t connected yet. Add the database connection to start. Your draft stays on this page.</div> : null}
    {studio.error ? <div className="studio-error-notice" role="alert"><span>{studio.error}</span><button type="button" aria-label="Dismiss message" onClick={() => studio.setError("")}>×</button></div> : null}

    <div ref={split} className={`studio-split mobile-show-${mobileView}`} style={{
      "--studio-chat-width": chatWidth === null ? "40%" : `${chatWidth}px`,
      ...(chatLayout.rightInset > 0 ? { "--studio-chat-inset": `${chatLayout.rightInset}px` } : {}),
    } as CSSProperties}>
      <nav className="studio-mobile-switch" aria-label="Workspace view"><button type="button" aria-pressed={mobileView === "map"} onClick={() => setMobileView("map")}>Idea map</button><button type="button" aria-pressed={mobileView === "chat"} onClick={() => setMobileView("chat")}>Conversation</button></nav>
      <main className="studio-main">
        <div className="studio-main-panel" id="studio-main-panel">
          <div className="studio-map-toolbar">
            <strong>Idea map</strong>
          </div>
            {researchOutdated(workspace?.revision ?? 0, mapRun) ? <div className="studio-version-notice">These findings relate to an earlier version of your idea. Your updated idea hasn’t been researched yet.</div> : null}
            <div className="studio-map-tools">
              {ideaSummaryBusy || presentationMatches && presentation?.status === "running" && !ideaSummaryStale ? <span role="status">Updating idea cards…</span> : workspace && (ideaSummaryError || ideaSummaryStale || presentationMatches && (presentation?.status === "partial" || presentation?.status === "failed")) ? <button type="button" onClick={() => { setIdeaSummaryBusy(true); setIdeaSummaryError(false); void studio.mutate(`/api/workspaces/${workspace.id}/idea-summaries`, "POST", { retry: true }).then((okay) => { if (!okay) setIdeaSummaryError(true); }).finally(() => setIdeaSummaryBusy(false)); }}>Retry idea summaries ↻</button> : null}
              {mapRun && (summaryBusy || mapRun.topicSummaryState?.status === "running" && !summaryStale) ? <span role="status">Preparing research summaries…</span> : mapRun && (summaryStale || summaryIncomplete || mapRun.topicSummaryState?.status === "failed" || summaryErrorId === mapRun.id) ? <button type="button" onClick={() => { if (workspace) { setSummaryBusy(true); setSummaryErrorId(null); void studio.mutate(`/api/workspaces/${workspace.id}/runs/${mapRun.id}/summaries`, "POST", { retry: true }).then((okay) => { if (!okay) setSummaryErrorId(mapRun.id); }).finally(() => setSummaryBusy(false)); } }}>Retry research summaries ↻</button> : null}
            </div>
            <IdeaBoard key={workspace?.id ?? "new"} cards={cards} positions={workspace?.positions ?? {}} onSelect={selectCard} rightInset={chatLayout.rightInset}
              onPosition={(id, point) => { if (workspace) void studio.mutate(`/api/workspaces/${workspace.id}`, "PATCH", { position: { id: mapPositionId(id), ...point } }); }} />
        </div>
      </main>
      <div className="studio-resizer" role="separator" aria-label="Resize conversation" title="Drag to resize conversation" aria-orientation="vertical" tabIndex={0}
        aria-valuemin={CHAT_CARD_MIN} aria-valuemax={chatLayout.maximum}
        aria-valuenow={Math.round(chatLayout.width || CHAT_CARD_MIN)} aria-valuetext={`${Math.round(chatLayout.width || CHAT_CARD_MIN)} pixels`}
        aria-controls="studio-conversation"
        onPointerDown={(event) => { if (event.button !== 0) return; event.preventDefault(); resizing.current = true; event.currentTarget.setPointerCapture(event.pointerId); }}
        onPointerMove={(event) => { if (resizing.current) resize(event.clientX); }}
        onPointerUp={() => { resizing.current = false; }} onPointerCancel={() => { resizing.current = false; }} onLostPointerCapture={() => { resizing.current = false; }}
        onKeyDown={(event) => { if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault(); const card = chatCard.current?.getBoundingClientRect();
          if (card) resize(card.left + (event.key === "ArrowLeft" ? -30 : 30));
        } }}><span /></div>
      <section ref={chatCard} id="studio-conversation" className="studio-chat" aria-label="Conversation">
        <div className="studio-chat-messages" ref={chatScroll} onScroll={(event) => {
          const el = event.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; if (stick.current) setNewMessages(false);
        }}>
          <div className="studio-chat-intro"><span className="studio-assistant-mark" aria-hidden="true">✳</span><div><h1>Let’s think it through.</h1></div>{!runs.length ? <span className="studio-interview-count" aria-label={`${progress?.turns ?? 0} of 15 replies`}>{Math.min(progress?.turns ?? 0, 15)}/15</span> : null}</div>
          <article className="studio-message is-assistant" aria-label="Assistant message"><p>What are you thinking of building or starting?</p></article>
          {rows.map((row) => row.type === "message" ? <article key={row.id} aria-label={row.message.role === "user" ? "Your message" : row.message.role === "system" ? "Workspace update" : "Assistant message"} data-card={row.message.card} className={`studio-message is-${row.message.role} ${row.message.kind === "edit" ? "is-edit" : ""}`}>
            {row.message.role === "user" ? <span className="studio-message-author">You</span> : null}
            <p>{row.message.kind === "result" ? row.message.text.replace("Open the report for the evidence, or ask me about a finding.", "Open a topic card for the evidence, or ask me about a finding.").replace("check the open questions in the report", "check the open questions on the map") : row.message.text}</p><SourceLinks message={row.message} />
          </article> : <ProgressCard key={row.id} run={row.run} onStop={() => void studio.mutate(`/api/runs/${row.id}`, "DELETE")} />)}
          {pendingText && !messages.some((message) => message.role === "user" && message.text === pendingText && Date.now() - Date.parse(message.createdAt) < 65_000) ? <article className="studio-message is-user" aria-label="Your message"><span className="studio-message-author">You</span><p>{pendingText}</p></article> : null}
          {studio.busy || workspace?.pendingMessage ? <div className="studio-thinking" role="status"><span /><span /><span /><span className="sr-only">Assistant is thinking</span></div> : null}
          {reviewing && !studio.busy && !workspace?.pendingMessage ? <section className="studio-review" aria-label="Idea summary">
            <div className="studio-review-heading"><h2>Review your idea</h2><span>{Math.min(progress?.turns ?? 0, progress?.limit ?? 15)}/{progress?.limit ?? 15}</span></div>
            <dl>{(Object.keys(CARD_LABEL) as IdeaCardKey[]).map((key) => <div key={key}>
              <dt>{CARD_LABEL[key]}<button type="button" aria-label={`Edit ${CARD_LABEL[key].toLowerCase()}`} onClick={() => editSummary(key)}>Edit</button></dt>
              <dd>{idea[key] || "Not decided"}</dd>
            </div>)}</dl>
            {progress?.unanswered ? <button type="button" className="studio-secondary-button" disabled={studio.busy} onClick={() => void studio.send(progress.unanswered!.text, progress.unanswered!.card)}>Retry last reply</button> : null}
            <button type="button" className="studio-primary-button" disabled={!idea.description || !studio.researchAvailable} onClick={() => setConfirming(true)}>Review and start research →</button>
            {!studio.researchAvailable ? <p className="studio-inline-error">Research is unavailable. Check the background service connection.</p> : null}
          </section> : null}
        </div>
        {!interviewClosed ? <div className="studio-composer-area">
          {newMessages ? <button type="button" className="studio-new-messages" onClick={() => { stick.current = true; if (chatScroll.current) chatScroll.current.scrollTop = chatScroll.current.scrollHeight; setNewMessages(false); }}>New messages ↓</button> : null}
          {idea.description && !reviewing && !runs.some(isActiveRun) ? <button type="button" className="studio-research-invite" onClick={() => setConfirming(true)} disabled={studio.busy}>
            {runs.some((run) => run.result) ? researchOutdated(workspace?.revision ?? 0, reportRun) ? "Review updated idea" : "Research again" : "Review idea"}<span>↗</span></button> : null}
          {selectedContext ? <div className="studio-context-label">Discussing: {CARD_LABEL[selectedContext]}<button type="button" aria-label="Clear selected card" onClick={() => setSelectedContext(undefined)}>×</button></div> : null}
          <form className="studio-composer" onSubmit={(event) => { event.preventDefault(); void send(); }}>
            <textarea ref={input} aria-label="Message assistant" rows={2} maxLength={8000} value={draft} placeholder={messages.length ? "Ask, explore, or change something…" : "Tell me your idea…"}
              onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); }
              }} />
            <div className="studio-composer-bottom"><button type="submit" disabled={!draft.trim() || studio.busy || studio.loading} aria-label="Send message">↑</button></div>
          </form>
        </div> : null}
      </section>
    </div>

    {historyOpen ? <aside id="studio-history" className="studio-history" aria-label="Your ideas" onKeyDown={(event) => { if (event.key === "Escape") setHistoryOpen(false); }}>
      <div className="studio-history-heading"><h2>Your ideas</h2><button ref={historyClose} type="button" aria-label="Close saved ideas" onClick={() => setHistoryOpen(false)}>×</button></div>
      <button type="button" className="studio-primary-button" onClick={newIdea} disabled={studio.busy}>+ New idea</button>
      <div className="studio-history-list">{studio.history.length ? studio.history.map((item) => <button type="button" key={item.id} aria-current={workspace?.id === item.id ? "page" : undefined}
        disabled={studio.busy} onClick={() => { void studio.open(item.id); setHistoryOpen(false); }}><strong>{item.title}</strong><span>{new Date(item.updatedAt).toLocaleDateString("en-GB")}</span></button>)
        : <p className="studio-muted">Your saved ideas will appear here.</p>}</div>
    </aside> : null}

    {selected ? <Dialog title={selected.label} onClose={() => setSelected(null)}>
      {selected.kind === "idea" && selected.key ? <>
        <label className="studio-edit-label" htmlFor="studio-card-edit">Idea summary</label><textarea id="studio-card-edit" className="studio-card-editor" rows={5} value={editValue}
          maxLength={selected.key === "description" ? 4000 : selected.key === "location" ? 500 : 1000} onChange={(event) => setEditValue(event.target.value)} />
        <p className="studio-muted">Changing this updates the idea. Earlier research keeps its original version.</p>
        <div className="studio-dialog-actions">{!interviewClosed ? <button type="button" className="studio-secondary-button" onClick={() => discuss(selected.label, selected.key)}>Discuss in chat</button> : null}
          <button type="button" className="studio-primary-button" disabled={savingCard || !workspace} onClick={async () => {
            if (!workspace || !selected.key) return; setSavingCard(true);
            const okay = await studio.mutate(`/api/workspaces/${workspace.id}/idea`, "PATCH", { revision: workspace.revision, key: selected.key, value: editValue });
            setSavingCard(false); if (okay) setSelected(null);
          }}>{savingCard ? "Saving…" : "Save changes"}</button></div>
      </> : selected.insight && mapRun ? <>
        {researchOutdated(workspace?.revision ?? 0, mapRun) ? <p className="studio-version-notice">This relates to an earlier version of your idea. Your updated idea hasn’t been checked.</p> : null}
        <InsightDetails key={selected.id} insight={selected.insight} report={mapRun.result?.dossier.research ?? mapRun.progress ?? undefined}
          resolution={workspace?.insightResolutions?.[selected.id]} outdated={researchOutdated(workspace?.revision ?? 0, mapRun)}
          canCheck={Boolean(workspace && studio.researchAvailable && !isActiveRunSafe(currentRun) && !starting)}
          onDiscuss={() => {
            const insight = selected.insight!; setMobileView("chat"); setSelected(null); setSelectedContext(insight.ideaKey);
            const resolution = workspace?.insightResolutions?.[selected.id];
            setDraft(`Let’s discuss this ${insight.kind === "concern" ? "concern" : insight.kind}: ${insight.title}. ${insight.explanation}${insight.nextCheck ? ` Next check: ${insight.nextCheck}` : ""}${resolution ? ` My proposed solution (unverified): ${resolution.explanation}` : ""}`);
            window.setTimeout(() => input.current?.focus(), 0);
          }}
          onCheck={async () => {
            if (!workspace) return;
            if (researchOutdated(workspace.revision, mapRun)) { setSelected(null); setConfirming(true); return; }
            setStarting(true);
            try {
              const insight = selected.insight!;
              const report = mapRun.result?.dossier.research ?? mapRun.progress;
              const question = report?.questions.find((q) => insight.questionIds.includes(q.id) || q.findingIds.some((id) => insight.findingIds.includes(id)));
              const resolution = workspace.insightResolutions?.[selected.id];
              const okay = await studio.mutate(`/api/workspaces/${workspace.id}/runs`, "POST", { id: crypto.randomUUID(), revision: workspace.revision,
                mode: "focused", ...(question && mapRun.result ? { focusQuestionId: question.id } : {}), focus: `${insight.title}. ${insight.nextCheck || insight.explanation}${resolution ? ` Proposed solution to verify (not established): ${resolution.explanation}` : ""}`.slice(0, 1000) });
              if (okay) setSelected(null);
            } finally { setStarting(false); }
          }}
          onResolve={async (action, explanation) => workspace ? studio.mutate(`/api/workspaces/${workspace.id}/insights`, "PATCH", {
            runId: mapRun.id, insightId: selected.insight!.id, action, explanation,
          }) : false} />
      </> : <>
        {researchOutdated(workspace?.revision ?? 0, mapRun) ? <p className="studio-version-notice">These sources relate to an earlier version of the idea.</p> : null}
        {(() => {
          const report = mapRun?.result?.dossier.research ?? mapRun?.progress;
          const topic = groupResearch(report).find((group) => group.id === selected.topic);
          const questions = topic?.questions ?? report?.questions.filter((question) => !selected.area || question.area === selected.area) ?? [];
          const ids = new Set(questions.flatMap((question) => question.findingIds));
          const findings = topic?.findings ?? report?.findings.filter((finding) => !selected.area || ids.has(finding.id)) ?? [];
          return <ResearchTopicDetails summary={cards.find((card) => card.id === selected.id)?.text ?? selected.text}
            isExcerpt={Boolean(findings.length && !mapRun?.topicSummaryState?.summaries.some((summary) => summary.topic === selected.topic))}
            findings={findings} questions={questions} onDiscussFinding={(finding) => discuss(selected.label, undefined, finding.quote)}
            onDiscussTopic={() => discuss(selected.area ? AREA_LABEL[selected.area] : selected.label)} />;
        })()}
      </>}
    </Dialog> : null}

    {confirming ? <Dialog title="Review your idea" onClose={() => { if (!starting) setConfirming(false); }}>
      <dl className="studio-confirmation">{(Object.keys(CARD_LABEL) as IdeaCardKey[]).map((key) => <div key={key}><dt>{CARD_LABEL[key]}<button type="button" disabled={starting} onClick={() => editSummary(key)}>Edit</button></dt><dd>{idea[key] || "Not decided"}</dd></div>)}</dl>
      {!studio.data?.researchAvailable ? <p className="studio-inline-error">Background research needs the Inngest connection in the server settings before it can start.</p> : null}
      <div className="studio-dialog-actions"><button type="button" className="studio-secondary-button" disabled={starting} onClick={() => { setConfirming(false); input.current?.focus(); }}>{interviewClosed ? "Close" : "Keep refining"}</button>
        <button type="button" className="studio-primary-button" disabled={starting || !idea.description || !studio.data?.researchAvailable} onClick={() => void begin()}>{starting ? "Starting…" : "Start research"}</button></div>
    </Dialog> : null}
  </div>;
}
function isActiveRunSafe(run?: WorkspaceRun): run is WorkspaceRun { return Boolean(run && isActiveRun(run)); }
