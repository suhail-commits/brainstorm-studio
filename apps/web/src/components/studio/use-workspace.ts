"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { WorkspaceSnapshot, WorkspaceState, isActiveRun, type IdeaCardKey } from "@brainstorm/shared";

export async function studioRequest(path: string, init?: RequestInit) {
  const response = await fetch(path, { ...init, headers: { "Content-Type": "application/json", ...init?.headers }, cache: "no-store" });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "Something went wrong. Please try again.");
  return body;
}
interface HistoryItem { id: string; title: string; updatedAt: string }
function remember(id: string | null) {
  try { if (id) localStorage.setItem("studio_last_workspace", id); else localStorage.removeItem("studio_last_workspace"); } catch { /* Database saving still works with browser storage blocked. */ }
}
export function useWorkspace() {
  const [data, setData] = useState<WorkspaceSnapshot | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [researchAvailable, setResearchAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const active = useRef<string | null>(null);
  const retry = useRef<{ text: string; id: string } | null>(null);
  const refreshHistory = useCallback(async () => {
    const result = await studioRequest("/api/workspaces");
    setConfigured(result.configured); setHistory(result.workspaces); setResearchAvailable(result.researchAvailable);
    return result;
  }, []);
  const accept = useCallback((value: unknown) => {
    const next = WorkspaceSnapshot.parse(value);
    if (next.workspace.id === active.current) setData(next);
    return next;
  }, []);
  const open = useCallback(async (id: string) => {
    active.current = id; setLoading(true); setError(""); setData(null);
    try {
      accept(await studioRequest(`/api/workspaces/${id}`));
      if (active.current === id) {
        window.history.replaceState(window.history.state, "", `/workspace?idea=${id}`);
        remember(id);
      }
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Couldn’t open this idea."); }
    finally { setLoading(false); }
  }, [accept]);
  useEffect(() => {
    let alive = true;
    void refreshHistory().then(async (result) => {
      if (!alive) return;
      const requested = new URL(window.location.href).searchParams.get("idea");
      let last: string | null = null;
      try { last = localStorage.getItem("studio_last_workspace"); } catch {}
      const id = requested || (result.workspaces.some((item: HistoryItem) => item.id === last) ? last : null);
      if (result.configured && id) await open(id);
    }).catch(() => { if (alive) setError("Saved ideas couldn’t load. Check the connection and try again."); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [refreshHistory, open]);
  const id = data?.workspace.id;
  const polling = Boolean(data?.runs.some((run) => isActiveRun(run) || run.topicSummaryState?.status === "running") || data?.workspace.pendingMessage || data?.workspace.ideaPresentation?.status === "running");
  useEffect(() => {
    if (!id) return;
    let alive = true, inFlight = false;
    const refresh = async () => {
      if (document.hidden || inFlight) return;
      inFlight = true;
      try { const next = await studioRequest(`/api/workspaces/${id}`); if (alive && active.current === id) accept(next); }
      catch { if (alive) setError("Connection lost. Your research can continue in the background; we’ll reconnect."); }
      finally { inFlight = false; }
    };
    const timer = polling ? window.setInterval(() => void refresh(), 3000) : undefined;
    const onVisible = () => { if (!document.hidden) void refresh(); };
    document.addEventListener("visibilitychange", onVisible); window.addEventListener("focus", onVisible);
    return () => { alive = false; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("focus", onVisible); };
  }, [id, polling, accept]);
  const newIdea = () => {
    active.current = null; setData(null); setError(""); retry.current = null;
    remember(null); window.history.replaceState(window.history.state, "", "/workspace");
  };
  const send = async (text: string, card?: IdeaCardKey) => {
    setBusy(true); setError("");
    try {
      let workspaceId = active.current;
      if (!workspaceId) {
        const created = WorkspaceState.parse(await studioRequest("/api/workspaces", { method: "POST" }));
        workspaceId = created.id; active.current = workspaceId;
        setData({ workspace: created, runs: [], researchAvailable });
        window.history.replaceState(window.history.state, "", `/workspace?idea=${workspaceId}`);
        remember(workspaceId);
      }
      const saved = data?.workspace.id === workspaceId ? data.workspace.messages.filter((message) => message.role === "user").at(-1) : undefined;
      const unanswered = saved?.text === text && !data?.workspace.messages.some((message) => message.id.startsWith(`reply-${saved.id}-`));
      const messageId = retry.current?.text === text ? retry.current.id : unanswered ? saved!.id : crypto.randomUUID();
      retry.current = { text, id: messageId };
      accept(await studioRequest(`/api/workspaces/${workspaceId}/messages`, { method: "POST", body: JSON.stringify({ id: messageId, text, card }) }));
      retry.current = null; await refreshHistory(); return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn’t send that message.");
      if (active.current) { try { accept(await studioRequest(`/api/workspaces/${active.current}`)); } catch {} }
      return false;
    } finally { setBusy(false); }
  };
  const mutate = async (path: string, method: string, body?: unknown) => {
    setError("");
    try {
      const response = await studioRequest(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
      if (response.workspace) accept(response);
      else if (active.current) accept(await studioRequest(`/api/workspaces/${active.current}`));
      void refreshHistory().catch(() => {}); return true;
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Couldn’t save that change."); return false; }
  };
  return { data, history, configured, researchAvailable, busy, loading, error, setError, open, newIdea, send, mutate };
}
