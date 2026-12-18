"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import {
  AlertTriangle,
  Cpu,
  Download,
  Layers,
  Moon,
  Play,
  RotateCcw,
  Square,
  Sun,
} from "lucide-react";
import { StreamConsole } from "@/components/StreamConsole";
import { WorkflowInspector } from "@/components/WorkflowInspector";
import {
  createInitialWorkflowState,
  exportRunToJson,
  formatCostUsd,
  formatDuration,
  MODEL_LIST,
  parseSseChunk,
  WORKFLOW_TEMPLATES,
  workflowReducer,
  type ModelId,
  type RunStatus,
} from "@/lib/workflow";

function runStatusBadge(status: RunStatus): {
  label: string;
  classes: string;
  dot: string;
} {
  switch (status) {
    case "idle":
      return {
        label: "Idle",
        classes:
          "border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300",
        dot: "bg-zinc-400",
      };
    case "streaming":
      return {
        label: "Streaming",
        classes:
          "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
        dot: "bg-amber-500 animate-pulse",
      };
    case "completed":
      return {
        label: "Completed",
        classes:
          "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
        dot: "bg-emerald-500",
      };
    case "aborted":
      return {
        label: "Cancelled",
        classes:
          "border-zinc-300 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300",
        dot: "bg-zinc-500",
      };
    case "error":
      return {
        label: "Failed",
        classes:
          "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
        dot: "bg-rose-500",
      };
  }
}

export function WorkspaceShell() {
  const [state, dispatch] = useReducer(
    workflowReducer,
    WORKFLOW_TEMPLATES[0].id,
    createInitialWorkflowState,
  );
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [simulateError, setSimulateError] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const stored = window.localStorage.getItem("ai-workspace-theme");
    const initial = stored === "light" ? "light" : "dark";
    setTheme(initial);
    document.documentElement.classList.toggle("dark", initial === "dark");
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    window.localStorage.setItem("ai-workspace-theme", next);
  };

  const handleStop = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
      dispatch({ type: "ABORT_RUN", timestamp: Date.now() });
    }
  }, []);

  const handleRun = useCallback(async () => {
    if (!state.prompt.trim() || state.status === "streaming") return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const runId = `run_${Math.random().toString(36).slice(2, 10)}`;
    dispatch({ type: "START_RUN", runId, timestamp: Date.now() });

    try {
      const response = await fetch("/api/workflows/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          runId,
          templateId: state.templateId,
          prompt: state.prompt,
          model: state.model,
          simulateError,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let message = `Request failed with HTTP ${response.status}`;
        try {
          const payload = (await response.json()) as { error?: string };
          if (payload.error) message = payload.error;
        } catch {
          // Keep status message
        }
        dispatch({
          type: "APPLY_EVENT",
          event: { type: "error", runId, message, timestamp: Date.now() },
        });
        return;
      }

      if (!response.body) {
        dispatch({
          type: "APPLY_EVENT",
          event: {
            type: "error",
            runId,
            message: "Server response did not contain a readable stream.",
            timestamp: Date.now(),
          },
        });
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let remainder = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        const decoded = decoder.decode(value, { stream: true });
        const parsed = parseSseChunk(remainder + decoded);
        remainder = parsed.remainder;

        for (const event of parsed.events) {
          dispatch({ type: "APPLY_EVENT", event });
        }
      }

      if (remainder.trim()) {
        const trailing = parseSseChunk(`${remainder}\n\n`);
        for (const event of trailing.events) {
          dispatch({ type: "APPLY_EVENT", event });
        }
      }
    } catch (err) {
      if (controller.signal.aborted) {
        return;
      }
      dispatch({
        type: "APPLY_EVENT",
        event: {
          type: "error",
          runId,
          message:
            err instanceof Error ? err.message : "Network error during stream",
          timestamp: Date.now(),
        },
      });
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  }, [state.prompt, state.status, state.templateId, state.model, simulateError]);

  const handleExportJson = useCallback(() => {
    const json = exportRunToJson(state);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${state.runId ?? state.templateId}-workflow.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, [state]);

  const handleReset = () => {
    if (state.status === "streaming") {
      abortRef.current?.abort();
      abortRef.current = null;
    }
    dispatch({ type: "RESET_RUN" });
  };

  const badge = runStatusBadge(state.status);
  const isStreaming = state.status === "streaming";

  return (
    <div className="flex min-h-screen flex-col">
      {/* Top Navigation & Telemetry Bar */}
      <header className="sticky top-0 z-20 border-b border-zinc-200/80 bg-white/85 backdrop-blur-md dark:border-zinc-800/80 dark:bg-[#09090b]/85">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-900 text-white dark:border-zinc-700 dark:bg-zinc-100 dark:text-zinc-950">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                  AI Workspace Kit
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium ${badge.classes}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
                  {badge.label}
                </span>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Next.js App Router · SSE Agent DAG · Typed Inspector
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Live Telemetry Pill */}
            <div className="hidden items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 font-mono text-xs text-zinc-600 md:flex dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300">
              <span>{state.metrics.totalTokens} tok</span>
              <span className="text-zinc-300 dark:text-zinc-700">|</span>
              <span>{formatCostUsd(state.metrics.estimatedCostUsd)}</span>
              <span className="text-zinc-300 dark:text-zinc-700">|</span>
              <span>{formatDuration(state.totalDurationMs)}</span>
            </div>

            {/* Model Selector */}
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
              <Cpu className="h-3.5 w-3.5 text-zinc-400" />
              <span className="sr-only">Model</span>
              <select
                aria-label="Select model"
                value={state.model}
                disabled={isStreaming}
                onChange={(e) =>
                  dispatch({
                    type: "SET_MODEL",
                    model: e.target.value as ModelId,
                  })
                }
                className="bg-transparent font-mono text-xs focus:outline-none disabled:opacity-50"
              >
                {MODEL_LIST.map((model) => (
                  <option
                    key={model.id}
                    value={model.id}
                    className="bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    {model.label}
                  </option>
                ))}
              </select>
            </label>

            {/* Export Run JSON */}
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-900"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Export JSON</span>
            </button>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-900"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-5 sm:px-6">
        {/* Prompt & Template Control Panel */}
        <section
          aria-label="Workflow prompt and templates"
          className="rounded-xl border border-zinc-200/90 bg-white p-4 shadow-xs dark:border-zinc-800/90 dark:bg-zinc-950"
        >
          {/* Template Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {WORKFLOW_TEMPLATES.map((tpl) => {
                const active = state.templateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    disabled={isStreaming}
                    onClick={() =>
                      dispatch({ type: "SET_TEMPLATE", templateId: tpl.id })
                    }
                    className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                      active
                        ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                        : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-300 dark:hover:bg-zinc-900"
                    }`}
                  >
                    <span
                      className={`rounded px-1 py-0.5 font-mono text-[10px] ${
                        active
                          ? "bg-white/15 text-white dark:bg-black/15 dark:text-zinc-950"
                          : "bg-zinc-200/70 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                      }`}
                    >
                      {tpl.badge}
                    </span>
                    {tpl.name}
                  </button>
                );
              })}
            </div>

            {/* Optional Failure Injection Toggle for QA / Demos */}
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-500 select-none dark:text-zinc-400">
              <input
                type="checkbox"
                checked={simulateError}
                disabled={isStreaming}
                onChange={(e) => setSimulateError(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-zinc-300 accent-rose-600 dark:border-zinc-700"
              />
              <AlertTriangle className="h-3.5 w-3.5 text-rose-500/80" />
              Simulate schema error
            </label>
          </div>

          {/* Prompt Editor */}
          <div className="relative">
            <label htmlFor="workflow-prompt" className="sr-only">
              Workflow prompt
            </label>
            <textarea
              id="workflow-prompt"
              rows={3}
              value={state.prompt}
              disabled={isStreaming}
              onChange={(e) =>
                dispatch({ type: "SET_PROMPT", prompt: e.target.value })
              }
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  void handleRun();
                }
              }}
              placeholder="Describe the engineering workflow task to execute..."
              className="w-full resize-y rounded-lg border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 text-sm leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-900/50 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-zinc-600 dark:focus:bg-zinc-950"
            />
          </div>

          {/* Action Bar */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 font-mono text-xs text-zinc-500 dark:text-zinc-400">
              <span>
                ~{state.metrics.inputTokens} prompt tok
              </span>
              {state.runId && (
                <>
                  <span>·</span>
                  <span>id: {state.runId}</span>
                </>
              )}
              {state.providerMode && (
                <>
                  <span>·</span>
                  <span>mode: {state.providerMode}</span>
                </>
              )}
              <span className="hidden sm:inline">·</span>
              <span className="hidden sm:inline">⌘/Ctrl + Enter to run</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>

              {isStreaming ? (
                <button
                  type="button"
                  onClick={handleStop}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-rose-500"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  Stop Stream
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!state.prompt.trim()}
                  onClick={() => void handleRun()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Run Workflow
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Two-Column Split: DAG Inspector + Live Streaming Console */}
        <div className="grid flex-1 grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <WorkflowInspector
              steps={state.steps}
              selectedStepId={state.selectedStepId}
              onSelectStep={(stepId) =>
                dispatch({ type: "SELECT_STEP", stepId })
              }
            />
          </div>

          <div className="lg:col-span-6">
            <StreamConsole state={state} onExportJson={handleExportJson} />
          </div>
        </div>
      </main>
    </div>
  );
}
