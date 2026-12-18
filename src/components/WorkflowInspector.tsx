"use client";

import { useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  Code2,
  Copy,
  FileCheck2,
  GitBranch,
  Loader2,
  Sparkles,
  Wrench,
} from "lucide-react";
import {
  formatDuration,
  type StepStatus,
  type WorkflowStep,
  type WorkflowStepKind,
} from "@/lib/workflow";

interface WorkflowInspectorProps {
  steps: WorkflowStep[];
  selectedStepId: WorkflowStepKind;
  onSelectStep: (stepId: WorkflowStepKind) => void;
}

function StepKindIcon({ kind }: { kind: WorkflowStepKind }) {
  switch (kind) {
    case "plan":
      return <GitBranch className="h-3.5 w-3.5" />;
    case "tool_call":
      return <Wrench className="h-3.5 w-3.5" />;
    case "schema_check":
      return <FileCheck2 className="h-3.5 w-3.5" />;
    case "synthesis":
      return <Sparkles className="h-3.5 w-3.5" />;
  }
}

function StepStatusIcon({ status }: { status: StepStatus }) {
  switch (status) {
    case "idle":
      return <Circle className="h-4 w-4 text-zinc-400 dark:text-zinc-600" />;
    case "running":
      return <Loader2 className="h-4 w-4 animate-spin text-amber-500" />;
    case "completed":
      return <CheckCircle2 className="h-4 w-4 text-emerald-500" />;
    case "error":
      return <AlertCircle className="h-4 w-4 text-rose-500" />;
  }
}

function statusPillClasses(status: StepStatus): string {
  switch (status) {
    case "idle":
      return "border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400";
    case "running":
      return "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300";
    case "completed":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
    case "error":
      return "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300";
  }
}

export function WorkflowInspector({
  steps,
  selectedStepId,
  onSelectStep,
}: WorkflowInspectorProps) {
  const [copiedPayload, setCopiedPayload] = useState<"input" | "output" | null>(
    null,
  );

  const selectedStep =
    steps.find((step) => step.id === selectedStepId) ?? steps[0];

  const handleCopy = async (kind: "input" | "output", data: unknown) => {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      setCopiedPayload(kind);
      window.setTimeout(() => setCopiedPayload(null), 1600);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  return (
    <section
      aria-label="Workflow DAG Inspector"
      className="flex flex-col gap-4"
    >
      {/* DAG Timeline Card */}
      <div className="rounded-xl border border-zinc-200/90 bg-white shadow-xs dark:border-zinc-800/90 dark:bg-zinc-950">
        <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-3 dark:border-zinc-800/80">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold tracking-wide text-zinc-900 uppercase dark:text-zinc-100">
              Execution DAG
            </span>
            <span className="rounded-md border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
              4 stages
            </span>
          </div>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            Click a node to inspect payload
          </span>
        </div>

        <ol className="divide-y divide-zinc-100 dark:divide-zinc-900">
          {steps.map((step) => {
            const isSelected = step.id === selectedStep.id;
            return (
              <li key={step.id}>
                <button
                  type="button"
                  onClick={() => onSelectStep(step.id)}
                  aria-current={isSelected ? "step" : undefined}
                  className={`group flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 focus-visible:ring-inset dark:focus-visible:ring-zinc-600 ${
                    isSelected
                      ? "bg-zinc-100/80 dark:bg-zinc-900/80"
                      : "hover:bg-zinc-50 dark:hover:bg-zinc-900/40"
                  }`}
                >
                  <div className="mt-0.5 shrink-0">
                    <StepStatusIcon status={step.status} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[11px] text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
                          <StepKindIcon kind={step.kind} />
                          {step.kind}
                        </span>
                        <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                          {step.title}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                        {step.tokenCount > 0 && (
                          <span>{step.tokenCount} tok</span>
                        )}
                        <span>{formatDuration(step.durationMs)}</span>
                        <ChevronRight
                          className={`h-3.5 w-3.5 transition-transform ${
                            isSelected
                              ? "translate-x-0.5 text-zinc-900 dark:text-zinc-100"
                              : "text-zinc-400 group-hover:translate-x-0.5"
                          }`}
                        />
                      </div>
                    </div>

                    <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                      {step.description}
                    </p>

                    {step.error && (
                      <p className="mt-2 rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 font-mono text-xs text-rose-700 dark:text-rose-300">
                        {step.error}
                      </p>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Selected Node Inspector */}
      <div className="rounded-xl border border-zinc-200/90 bg-white shadow-xs dark:border-zinc-800/90 dark:bg-zinc-950">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/80 px-4 py-3 dark:border-zinc-800/80">
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 text-zinc-500" />
            <span className="text-xs font-semibold tracking-wide text-zinc-900 uppercase dark:text-zinc-100">
              Node Inspector
            </span>
            <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
              / {selectedStep.id}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {selectedStep.dependsOn.length > 0 && (
              <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                deps: {selectedStep.dependsOn.join(", ")}
              </span>
            )}
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[11px] capitalize ${statusPillClasses(
                selectedStep.status,
              )}`}
            >
              {selectedStep.status}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 divide-y divide-zinc-200/80 md:grid-cols-2 md:divide-x md:divide-y-0 dark:divide-zinc-800/80">
          {/* Input Pane */}
          <div className="flex flex-col p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono text-[11px] font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
                Input Context
              </span>
              <button
                type="button"
                disabled={!selectedStep.input}
                onClick={() => handleCopy("input", selectedStep.input)}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-[11px] text-zinc-600 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900"
              >
                {copiedPayload === "input" ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-500" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <pre className="max-h-56 overflow-auto rounded-lg border border-zinc-200/80 bg-zinc-50 p-3 font-mono text-xs leading-relaxed text-zinc-800 dark:border-zinc-800/80 dark:bg-zinc-900/60 dark:text-zinc-200">
              {selectedStep.input
                ? JSON.stringify(selectedStep.input, null, 2)
                : "// Waiting for step execution..."}
            </pre>
          </div>

          {/* Output Pane */}
          <div className="flex flex-col p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono text-[11px] font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
                Structured Output
              </span>
              <button
                type="button"
                disabled={!selectedStep.output}
                onClick={() => handleCopy("output", selectedStep.output)}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-[11px] text-zinc-600 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900"
              >
                {copiedPayload === "output" ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-500" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <pre className="max-h-56 overflow-auto rounded-lg border border-zinc-200/80 bg-zinc-50 p-3 font-mono text-xs leading-relaxed text-zinc-800 dark:border-zinc-800/80 dark:bg-zinc-900/60 dark:text-zinc-200">
              {selectedStep.output
                ? JSON.stringify(selectedStep.output, null, 2)
                : selectedStep.status === "running"
                  ? "// Streaming node output..."
                  : "// No output recorded yet."}
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
}
