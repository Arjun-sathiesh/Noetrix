"use client";

import { useState } from "react";
import { ArrowRight, CheckCircle2, ChevronRight, Search, ShieldCheck } from "lucide-react";
import type { RunState } from "@/lib/types";
import { setCloudConsent } from "@/lib/api";

const names: Record<string, string> = {
  ingestion: "Dataset intake", planner: "Master Planner", supervisor: "Supervisor",
  profile: "Profiling Agent", profiler: "Profiling Agent", profiler_agent: "Profiling Agent",
  cleaning: "Cleaning Agent", propose_cleaning: "Cleaning proposal", apply_cleaning: "Apply approved cleaning",
  cleaning_agent_propose: "Cleaning proposal", cleaning_agent_apply: "Apply approved cleaning",
  eda_and_stats: "EDA & Statistics", eda_stats_agent: "EDA & Statistics",
  visualization: "Visualization Agent", visualization_agent: "Visualization Agent",
  insight_and_report: "Insight & Reporting", insight_report_agent: "Insight & Reporting",
  ml_framing: "AutoML (legacy proposal)", ml_framing_agent: "AutoML (legacy proposal)",
  automl_propose: "AutoML Agent",
  automl: "AutoML Agent", automl_agent: "AutoML Agent",
  tuning: "Tuning & Explainability", tuning_agent: "Tuning & Explainability",
  tuning_explain_agent: "Tuning & Explainability",
  data_quality_critic: "Data Quality Critic", analysis_critic: "Analysis Critic",
  statistics_critic: "Analysis Critic (legacy statistics review)",
  visualization_critic: "Analysis Critic (legacy chart review)",
  insights_critic: "Analysis Critic (legacy report review)",
  ml_critic: "ML Critic", user: "You",
};
const label = (id: string) => names[id] ?? id.replaceAll("_", " ");
const kinds: Record<string, [string, string]> = {
  delegate: ["Task assigned", "The supervisor selected the next task or execution mode."],
  result: ["Result returned", "This component reported its output."],
  validate: ["Review requested", "The output was submitted for quality checks."],
  revision: ["Correction requested", "A check found an issue that needs correction."],
  approve: ["Check passed / approved", "The sender accepted this step or confirmed an action."],
  warning: ["Attention needed", "Review this finding. A warning does not necessarily stop the run."],
  error: ["Action blocked", "This step could not proceed or needs review."],
  request: ["Input requested", "An agent or user was asked to provide information or approval."],
  replan: ["Plan or method revised", "The strategy or recovery method changed."],
};
const panel = "rounded-2xl border border-desk-line bg-desk-panel p-5 sm:p-6";
const attention = (kind: string) => ["warning", "error", "revision"].includes(kind);

export function AuditTrace({ run, onUpdated }: { run: RunState; onUpdated?: () => void }) {
  const [privacyError, setPrivacyError] = useState("");
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  async function updatePrivacy(allow: boolean) {
    setSavingPrivacy(true);
    setPrivacyError("");
    try {
      await setCloudConsent(run.run_id, allow);
      onUpdated?.();
    } catch (error) {
      setPrivacyError(error instanceof Error ? error.message : "Could not update cloud consent.");
    } finally {
      setSavingPrivacy(false);
    }
  }
  const [view, setView] = useState("decisions");
  const [query, setQuery] = useState("");
  const [agent, setAgent] = useState("all");
  const [expanded, setExpanded] = useState(false);
  const messages = run.agent_messages ?? [];
  const events = messages.map((message, index) => ({ ...message, index }));
  const filtered = events.filter((m) => {
    const category = view === "all" || (view === "attention" ? attention(m.kind)
      : view === "checks" ? m.sender.includes("critic") || m.receiver.includes("critic")
      : ["delegate", "replan", "revision", "request"].includes(m.kind) || m.sender === "planner");
    return category && (agent === "all" || m.sender === agent || m.receiver === agent)
      && [label(m.sender), label(m.receiver), m.detail, m.kind].join(" ").toLowerCase().includes(query.toLowerCase());
  });
  const visible = expanded ? filtered : filtered.slice(-15);
  const actors = [...new Set(messages.flatMap((m) => [m.sender, m.receiver]))].sort();
  const plan = run.execution_plan;
  const stage = run.stage === "awaiting_cleaning_approval"
    ? "Waiting for your cleaning approval"
    : run.stage === "review_required" ? "Paused for review"
    : run.stage === "report_ready" ? "Analytics report ready" : label(run.stage);
  const warnings = messages.filter((m) => attention(m.kind)).length;
  const trace = run.trace ?? [];

  return (
    <div className="space-y-6 text-desk-ink">
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-desk-accent">Behind your analysis</p>
        <h2 className="mt-2 text-2xl font-semibold">Understand every step</h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-desk-muted">
          Follow the plan, see what agents decided, and review the checks on their work.
          Entries show recorded decisions and results. Historical warnings stay visible after recovery.
        </p>
      </header>

      <section className={panel}>
        <h3 className="font-semibold">Cloud analysis preference</h3>
        <label className="mt-3 flex items-start gap-3 text-sm text-desk-body">
          <input type="checkbox" checked={run.allow_cloud_analysis === true} disabled={savingPrivacy}
            onChange={(event) => void updatePrivacy(event.target.checked)} className="mt-1" />
          <span>Allow Gemini to receive metadata, selected analysis results and ML goals for this dataset.
            These may include data values. Turn this off to use local analysis for future steps.</span>
        </label>
        {privacyError && <p role="alert" className="mt-2 text-sm text-desk-amber">{privacyError}</p>}
      </section>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ["Current state", stage],
          ["Analytics progress", plan ? `${(run.completed ?? []).filter((id) => plan.tasks.some((t) => t.agent === id)).length} / ${plan.tasks.length} steps completed` : "No plan recorded"],
          ["Findings in history", `${warnings} warnings, corrections or blocks`],
        ].map(([title, value]) => (
          <div key={title} className="rounded-xl border border-desk-line bg-desk-panel p-4">
            <p className="text-xs text-desk-muted">{title}</p><p className="mt-2 text-sm font-semibold">{value}</p>
          </div>
        ))}
      </div>

      <section className={panel}>
        <h3 className="font-semibold">1. The plan and its progress</h3>
        <p className="mt-2 text-sm leading-relaxed text-desk-muted">{plan?.basis ?? "This run has no saved execution plan."}</p>
        {plan && <>
          <ol className="mt-5 grid gap-2 sm:grid-cols-2">
            {plan.tasks.map((task, index) => {
              const done = run.completed?.includes(task.agent);
              const approval = task.agent === "apply_cleaning" && run.stage === "awaiting_cleaning_approval";
              const status = done ? "Completed" : approval ? "Needs your approval"
                : run.attempts?.[task.agent] ? "Attempt recorded" : "Pending";
              return <li key={task.agent} className="flex items-center gap-3 rounded-xl border border-desk-line p-3">
                {done ? <CheckCircle2 className="h-4 w-4 shrink-0 text-desk-accent" /> : <span className="w-4 shrink-0 text-xs text-desk-muted">{index + 1}</span>}
                <div className="min-w-0 flex-1"><p className="text-sm font-medium">{label(task.agent)}</p>
                  <p className="mt-1 text-xs text-desk-muted">{status}{run.attempts?.[task.agent] ? ` · ${run.attempts[task.agent]} attempt(s)` : ""}</p></div>
              </li>;
            })}
          </ol>
          <p className="mt-4 text-xs leading-relaxed text-desk-muted">
            Up to {plan.retry_limit} retry per analytics task and {plan.revision_budget} revisions overall.
            Completed means the workflow finished that step. Critic reviews appear separately below.
          </p>
        </>}
      </section>

      <section className={panel}>
        <h3 className="font-semibold">2. Agent decisions and quality reviews</h3>
        <p className="mt-2 text-sm text-desk-muted">Read the recorded explanation under each action. Event numbers preserve the original sequence across filters.</p>
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Event category">
          {[["decisions", "Decisions"], ["checks", "Quality checks"], ["attention", "Needs attention"], ["all", "All events"]].map(([id, title]) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => { setView(id); setExpanded(false); }}
              className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${view === id ? "border-desk-accent bg-desk-tint text-desk-accent" : "border-desk-line text-desk-body hover:bg-desk-inset"}`}>{title}</button>
          ))}
        </div>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <label className="flex flex-1 items-center gap-2 rounded-lg border border-desk-line bg-desk-inset px-3">
            <Search className="h-4 w-4 shrink-0 text-desk-muted" />
            <input aria-label="Search agent events" placeholder="Search decisions or findings..." value={query} onChange={(e) => setQuery(e.target.value)}
              className="w-full bg-transparent py-2.5 text-sm outline-none" />
          </label>
          <select aria-label="Filter by agent" value={agent} onChange={(e) => setAgent(e.target.value)} className="rounded-lg border border-desk-line bg-desk-inset px-3 py-2 text-sm">
            <option value="all">All agents</option>{actors.map((id) => <option key={id} value={id}>{label(id)}</option>)}
          </select>
        </div>
        <div className="mt-4" aria-live="polite">
          <p className="mb-3 text-xs text-desk-muted">{visible.length} of {filtered.length} matching events{!expanded && filtered.length > 15 ? " · showing the most recent 15" : ""}</p>
          {!visible.length && <p className="rounded-xl bg-desk-inset p-5 text-sm text-desk-muted">{messages.length ? "No recorded events match these filters." : "No agent messages were saved for this run."}</p>}
          <ol className="space-y-3">
            {visible.map((m) => {
              const [title, meaning] = kinds[m.kind] ?? [label(m.kind), "Recorded workflow event."];
              return <li key={m.index} className="rounded-xl border border-desk-line p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className={`font-semibold ${attention(m.kind) ? "text-desk-amber" : "text-desk-accent"}`}>#{m.index + 1} · {title}</span>
                  <span className="text-desk-muted">Attempt {m.attempt}</span>
                </div>
                <p className="mt-2 flex flex-wrap items-center gap-2 text-sm font-medium">{label(m.sender)} <ArrowRight aria-label="to" className="h-3 w-3 text-desk-muted" /> {label(m.receiver)}</p>
                <p className="mt-2 text-xs text-desk-muted">{meaning}</p>
                <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-desk-body">{m.detail}</p>
                <details className="mt-3 text-xs text-desk-muted">
                  <summary className="cursor-pointer">Technical event details</summary>
                  <pre className="mt-2 overflow-auto rounded-lg bg-desk-inset p-3">{JSON.stringify(m, null, 2)}</pre>
                </details>
              </li>;
            })}
          </ol>
          {filtered.length > 15 && <button type="button" onClick={() => setExpanded(!expanded)} className="mt-4 rounded-lg border border-desk-line px-4 py-2 text-sm text-desk-accent">{expanded ? "Show recent events" : `Show all ${filtered.length} matching events`}</button>}
        </div>
      </section>

      <section className={panel}>
        <h3 className="font-semibold">3. Changes made to your data</h3>
        <p className="mt-2 text-sm text-desk-muted">Applied operations changed the analytics dataset. Skipped operations left it unchanged.</p>
        {!run.cleaning_log?.length ? <p className="mt-4 text-sm text-desk-muted">No cleaning operations recorded. Review the Cleaning Plan to approve the proposed changes.</p>
          : <ul className="mt-4 divide-y divide-desk-line">{run.cleaning_log.map((entry, i) => (
            <li key={`${entry.id}-${i}`} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">{label(entry.action)}{entry.column && <span className="ml-2 font-mono text-desk-accent">{entry.column}</span>}</p>
                <span className={`text-xs ${entry.status === "error" || entry.status === "skipped_missing_column" ? "text-desk-amber" : "text-desk-muted"}`}>{label(entry.status)}</span>
              </div>
              <p className="mt-1 break-words text-xs leading-relaxed text-desk-muted">{entry.detail || "No further details recorded."}</p>
            </li>
          ))}</ul>}
      </section>

      <section className={panel}>
        <h3 className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-4 w-4 text-desk-accent" />4. How each worker ran</h3>
        <p className="mt-2 text-sm leading-relaxed text-desk-muted">Gemini assisted means the model response was accepted. Local computation can reflect a selected mode or unavailable credentials. Fallback means a model response failed or was rejected. Planner and supervisor decisions are recorded in the event list.</p>
        {!trace.length && <p className="mt-4 text-sm text-desk-muted">No worker execution records saved.</p>}
        <ul className="mt-4 divide-y divide-desk-line">{trace.map((t, i) => (
          <li key={`${t.agent}-${i}`} className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-medium">{label(t.agent)}</span>
              <span className="text-xs text-desk-muted">{Number.isFinite(t.duration_ms) ? `${(t.duration_ms / 1000).toFixed(2)} s` : "Duration unavailable"}</span>
            </div>
            <p className={`mt-1 text-xs ${t.llm_fallback_reason ? "text-desk-amber" : "text-desk-accent"}`}>{t.used_llm ? "Gemini assisted" : t.llm_fallback_reason ? "Local fallback" : "Local computation"}</p>
            {t.llm_fallback_reason && <p className="mt-2 break-words text-xs text-desk-muted">{t.llm_fallback_reason}</p>}
            <details className="mt-2 text-xs text-desk-muted"><summary className="flex cursor-pointer items-center gap-1"><ChevronRight className="h-3 w-3" />Execution details</summary><pre className="mt-2 overflow-auto rounded-lg bg-desk-inset p-3">{JSON.stringify(t, null, 2)}</pre></details>
          </li>
        ))}</ul>
      </section>
    </div>
  );
}
