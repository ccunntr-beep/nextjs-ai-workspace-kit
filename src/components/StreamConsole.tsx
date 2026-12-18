"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Braces,
  Check,
  Copy,
  Download,
  Terminal,
} from "lucide-react";
import {
  exportRunToJson,
  type WorkflowRunState,
} from "@/lib/workflow";

type ConsoleTab = "output" | "events" | "payload";

interface StreamConsoleProps {
  state: WorkflowRunState;
  onExportJson: () => void;
}

export function StreamConsole({ state, onExportJson }: StreamConsoleProps) {
  const [activeTab, setActiveTab] = useState<ConsoleTab>("output");
  const [copied, setCopied] = useState(false);
  const outputRef = useRef<HTMLDivElement | null>(null);

  const exportPayload = useMemo(() => exportRunToJson(state), [state]);

  // Collapse consecutive token events slightly in the Event Stream inspector?
  // Better: show all structured lifecycle events plus a live token counter badge so the feed stays readable and fast.
  const structuredEvents = useMemo(() => {
    const items: Array<{
      key: string;
      type: string;
      stepId?: string;
      timestamp: number;
      summary: string;
      detail?: unknown;
    }> = [];
    let tokenBatchCount = 0;

    for (let i = 0; i < state.events.length; i += 1) {
      const ev = state.events[i];
      if (ev.type === "token") {
        tokenBatchCount += 1;
        const next = state.events[i + 1];
        if (!next || next.type !== "token") {
          items.push({
            key: `tok-${i}`,
            type: "token",
            stepId: ev.stepId,
            timestamp: ev.timestamp,
            summary: `Streamed ${tokenBatchCount} token delta frame${
              tokenBatchCount === 1 ? "" : "s"
            }`,
          });
          tokenBatchCount = 0;
        }
        continue;
      }

      if (ev.type === "run_start") {
        items.push({
          key: `ev-${i}`,
          type: ev.type,
          timestamp: ev.timestamp,
          summary: `Run ${ev.runId} started (${ev.model} · ${ev.providerMode})`,
          detail: ev,
        });
      } else if (ev.type === "step_start") {
        items.push({
          key: `ev-${i}`,
          type: ev.type,
          stepId: ev.stepId,
          timestamp: ev.timestamp,
          summary: `Started ${ev.stepId}: ${ev.title}`,
          detail: ev.input,
        });
      } else if (ev.type === "step_complete") {
        items.push({
          key: `ev-${i}`,
          type: ev.type,
          stepId: ev.stepId,
          timestamp: ev.timestamp,
          summary: `Completed ${ev.stepId} in ${ev.durationMs}ms (${ev.tokenCount} tok)`,
          detail: ev.output,
        });
      } else if (ev.type === "step_error") {
        items.push({
          key: `ev-${i}`,
          type: ev.type,
          stepId: ev.stepId,
          timestamp: ev.timestamp,
          summary: `Failed ${ev.stepId}: ${ev.error}`,
        });
      } else if (ev.type === "done") {
        items.push({
          key: `ev-${i}`,
          type: ev.type,
          timestamp: ev.timestamp,
          summary: `Run finished in ${ev.totalDurationMs}ms (${ev.totalTokens} output tok)`,
        });
      } else if (ev.type === "error") {
        items.push({
          key: `ev-${i}`,
          type: ev.type,
          timestamp: ev.timestamp,
          summary: ev.message,
        });
      }
    }

    return items;
  }, [state.events]);

  useEffect(() => {
    if (activeTab === "output" && outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [state.streamOutput, activeTab]);

  const copyContent =
    activeTab === "output"
      ? state.streamOutput
      : activeTab === "payload"
        ? exportPayload
        : JSON.stringify(state.events, null, 2);

  const handleCopy = async () => {
    if (!copyContent) return;
    try {
      await navigator.clipboard.writeText(copyContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard API unavailable
    }
  };

  const tabClass = (tab: ConsoleTab) =>
    `inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
      activeTab === tab
        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
        : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
    }`;

  return (
    <section
      aria-label="Live Streaming Console"
      className="flex h-full min-h-[520px] flex-col rounded-xl border border-zinc-200/90 bg-white shadow-xs dark:border-zinc-800/90 dark:bg-zinc-950"
    >
      {/* Console Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/80 px-4 py-2.5 dark:border-zinc-800/80">
        <div role="tablist" aria-label="Console views" className="flex items-center gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "output"}
            onClick={() => setActiveTab("output")}
            className={tabClass("output")}
          >
            <Terminal className="h-3.5 w-3.5" />
            Live Output
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "events"}
            onClick={() => setActiveTab("events")}
            className={tabClass("events")}
          >
            <Activity className="h-3.5 w-3.5" />
            SSE Events
            <span className="ml-0.5 rounded bg-black/10 px-1 font-mono text-[10px] dark:bg-white/15">
              {state.events.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "payload"}
            onClick={() => setActiveTab("payload")}
            className={tabClass("payload")}
          >
            <Braces className="h-3.5 w-3.5" />
            Run JSON
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopy}
            disabled={!copyContent}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-500" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900"
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </button>
        </div>
      </div>

      {/* Console Body */}
      <div
        ref={outputRef}
        className="flex-1 overflow-auto p-4"
      >
        {activeTab === "output" && (
          <div className="flex h-full flex-col">
            {state.streamOutput ? (
              <div className="space-y-2 font-mono text-[13px] leading-relaxed whitespace-pre-wrap text-zinc-800 dark:text-zinc-200">
                {state.streamOutput}
                {state.status === "streaming" && (
                  <span
                    aria-hidden="true"
                    className="ml-0.5 inline-block h-4 w-2 animate-pulse bg-zinc-900 align-middle dark:bg-zinc-100"
                  />
                )}
              </div>
            ) : state.status === "streaming" ? (
              <div className="flex h-full min-h-[260px] flex-col items-center justify-center gap-2 text-center">
                <div className="h-2 w-2 animate-ping rounded-full bg-amber-500" />
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  Executing upstream DAG stages…
                </p>
                <p className="max-w-xs text-xs text-zinc-500 dark:text-zinc-400">
                  Synthesis tokens stream here automatically once planning, tool
                  execution, and schema checks pass.
                </p>
              </div>
            ) : state.status === "error" ? (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 font-mono text-xs text-rose-700 dark:text-rose-300">
                <p className="font-semibold">Workflow halted with error</p>
                <p className="mt-1">{state.error ?? "Unknown stream failure."}</p>
              </div>
            ) : (
              <div className="flex h-full min-h-[260px] flex-col items-center justify-center gap-2 text-center">
                <Terminal className="h-6 w-6 text-zinc-400 dark:text-zinc-600" />
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  Ready to stream workflow output
                </p>
                <p className="max-w-sm text-xs text-zinc-500 dark:text-zinc-400">
                  Select a template or edit the prompt above, then click{" "}
                  <span className="font-medium text-zinc-900 dark:text-zinc-100">
                    Run Workflow
                  </span>{" "}
                  to stream live SSE frames from{" "}
                  <code className="rounded bg-zinc-100 px-1 py-0.5 text-[11px] dark:bg-zinc-900">
                    /api/workflows/stream
                  </code>
                  .
                </p>
              </div>
            )}
          </div>
        )}

        {activeTab === "events" && (
          <div className="space-y-2">
            {structuredEvents.length === 0 ? (
              <p className="py-12 text-center text-xs text-zinc-500 dark:text-zinc-400">
                No SSE events captured yet. Run a workflow to inspect wire frames.
              </p>
            ) : (
              structuredEvents.map((item) => (
                <div
                  key={item.key}
                  className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-2.5 dark:border-zinc-800/80 dark:bg-zinc-900/50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300">
                        {item.type}
                      </span>
                      {item.stepId && (
                        <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                          {item.stepId}
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[10px] text-zinc-400">
                      {new Date(item.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-700 dark:text-zinc-300">
                    {item.summary}
                  </p>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === "payload" && (
          <pre className="font-mono text-xs leading-relaxed text-zinc-800 dark:text-zinc-200">
            {exportPayload}
          </pre>
        )}
      </div>
    </section>
  );
}
