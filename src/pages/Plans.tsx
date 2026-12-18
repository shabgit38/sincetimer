import { useEffect, useMemo, useRef, useState } from "react";
import { format, isValid, parseISO } from "date-fns";
import { ChevronDown, Pencil, Star, Trash2 } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";

import PlanCalendar from "@/components/plans/PlanCalendar";
import { deleteEntry, updateEntry } from "@/lib/db";
import { getScheduledWeekdayLabels } from "@/lib/planScheduler";
import {
  deletePlanSession,
  getPlanMetrics,
  getPlansWithSessions,
  updatePlanSession,
  updatePlanSessionStatus,
} from "@/lib/plans";
import { getPlanStatus, isPlanStatusReadOnly } from "@/lib/planStatus";
import { computeTimeSummary } from "@/lib/timeUtils";
import type { Entry } from "@/types/entry";
import type { PlanEffortLevel, PlanMetrics, PlanSession, PlanSessionStatus, PlanWithSessions } from "@/types/plan";

function getPlanTypeLabel(value: unknown) {
  if (value === "habit") return "Habit";
  if (value === "practice") return "Practice";
  return "Learning";
}

function formatOptionLabel(value: string) {
  return value
    .split(" ")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join(" ");
}

function getPlanCategoryLabel(entry: PlanWithSessions["entry"]) {
  return entry.category.trim().toLocaleLowerCase() === "plan"
    ? getPlanTypeLabel(entry.metadata.plan_type)
    : formatOptionLabel(entry.category);
}

function formatPlanDate(value: unknown) {
  if (typeof value !== "string" || !value) return null;
  const date = parseISO(value);
  return isValid(date) ? format(date, "MMM d, yyyy") : null;
}

function getPlanDateRange(entry: Entry) {
  const start = formatPlanDate(entry.metadata.start_date) ?? formatPlanDate(entry.entry_date);
  const end = formatPlanDate(entry.metadata.end_date);
  if (!start) return null;
  return end ? `${start} – ${end}` : `${start} – No end date`;
}

function getPlanDueCopy(entry: Entry, nextSession: PlanSession | null) {
  const planStatus = getPlanStatus(entry.metadata);
  if (planStatus === "paused") {
    return { tone: "neutral", label: "Paused", detail: "Sessions are on hold" };
  }
  if (planStatus === "completed") {
    return { tone: "neutral", label: "Completed", detail: "Remaining sessions skipped" };
  }
  const dueDate = nextSession?.session_date ?? null;
  const summary = computeTimeSummary(entry.entry_date, dueDate);
  if (!dueDate) return { tone: "neutral", label: "No upcoming session", detail: "No schedule" };
  if (summary.isOverdue) return { tone: "overdue", label: `${Math.abs(summary.nextDueIn ?? 0)} days overdue`, detail: "Needs attention" };
  if (summary.nextDueIn === 0) return { tone: "today", label: "Due today", detail: "Ready to log" };
  if ((summary.nextDueIn ?? 0) <= 7) return { tone: "soon", label: `Due in ${summary.nextDueIn} days`, detail: "Coming up" };
  return { tone: "normal", label: `Due in ${summary.nextDueIn} days`, detail: "On track" };
}

function getToneClasses(tone: string) {
  if (tone === "overdue") return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200";
  if (tone === "today") return "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200";
  if (tone === "soon") return "border-amber-100 bg-amber-50/70 text-amber-700 dark:border-amber-500/20 dark:bg-amber-950/20 dark:text-amber-200";
  return "border-stone-200 bg-stone-50 text-stone-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-300";
}

function HeaderMetrics({
  metrics,
  entryId,
  title,
  onDelete,
  deleting,
}: {
  metrics: PlanMetrics;
  entryId: string;
  title: string;
  onDelete: () => void;
  deleting: boolean;
}) {
  const items = [
    { label: "Progress", value: `${metrics.completionRate}%` },
    { label: "Done", value: `${metrics.completed}/${metrics.total}` },
    { label: "Scheduled", value: metrics.scheduled },
    { label: "Missed", value: metrics.missed },
  ];

  return (
    <div className="flex flex-wrap justify-end gap-2">
      {items.map((item) => (
        <div
          key={item.label}
          className="rounded-xl border border-emerald-300 bg-emerald-50/60 px-3 py-1.5 text-right dark:border-emerald-500/40 dark:bg-emerald-950/20"
        >
          <p className="text-[11px] text-emerald-700 dark:text-emerald-200">{item.label}</p>
          <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50">{item.value}</p>
        </div>
      ))}
      <Link
        to={`/edit/${entryId}`}
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center self-center rounded-md border border-sky-300/70 bg-transparent text-sky-700 transition hover:border-sky-400 hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-400 dark:border-sky-300/65 dark:text-sky-200 dark:hover:border-sky-200 dark:hover:bg-sky-400/10"
        aria-label={`Edit ${title}`}
        title="Edit"
      >
        <Pencil className="h-3 w-3 stroke-[2.4]" />
      </Link>
      <button
        type="button"
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center self-center rounded-md border border-rose-300/70 bg-transparent text-rose-700 transition hover:border-rose-400 hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-400 disabled:cursor-wait disabled:opacity-60 dark:border-rose-300/65 dark:text-rose-200 dark:hover:border-rose-200 dark:hover:bg-rose-400/10"
        onClick={onDelete}
        disabled={deleting}
        aria-label={`Delete ${title}`}
        title="Delete goal"
      >
        <Trash2 className="h-3 w-3 stroke-[2.4]" />
      </button>
    </div>
  );
}

export default function Plans() {
  const [searchParams] = useSearchParams();
  const focusGoalId = searchParams.get("focus");
  const [plans, setPlans] = useState<PlanWithSessions[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deletingGoalId, setDeletingGoalId] = useState<string | null>(null);
  const [favoriteSavingIds, setFavoriteSavingIds] = useState<Set<string>>(() => new Set());
  const [expandedPlanIds, setExpandedPlanIds] = useState<Set<string>>(() => new Set());
  const handledFocusId = useRef<string | null>(null);
  const pendingFocusId = useRef<string | null>(null);

  const loadPlans = async () => {
    setLoading(true);
    setError(null);
    try {
      setPlans(await getPlansWithSessions());
    } catch (loadError) {
      console.error(loadError);
      setError("Unable to load goals.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPlans();
  }, []);

  useEffect(() => {
    if (loading || !focusGoalId || handledFocusId.current === focusGoalId) return;
    if (!plans.some(({ entry }) => entry.id === focusGoalId)) return;

    handledFocusId.current = focusGoalId;
    pendingFocusId.current = focusGoalId;
    setExpandedPlanIds((current) => new Set(current).add(focusGoalId));
  }, [focusGoalId, loading, plans]);

  useEffect(() => {
    const pendingId = pendingFocusId.current;
    if (!pendingId || !expandedPlanIds.has(pendingId)) return;

    document.getElementById(`goal-${pendingId}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    pendingFocusId.current = null;
  }, [expandedPlanIds]);

  const planSummaries = useMemo(
    () =>
      plans.map((plan) => ({
        ...plan,
        metrics: getPlanMetrics(plan.sessions),
      })),
    [plans]
  );

  const handleSetStatus = async (session: PlanSession, status: PlanSessionStatus, effortLevel?: PlanEffortLevel) => {
    setUpdatingId(session.id);
    try {
      await updatePlanSessionStatus(session.id, status, effortLevel);
      await loadPlans();
    } catch (saveError) {
      console.error(saveError);
      setError("Unable to update this session.");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleUpdateSession = async (
    session: PlanSession,
    updates: Partial<Pick<PlanSession, "session_date" | "status" | "notes" | "title" | "metadata">>
  ) => {
    setUpdatingId(session.id);
    try {
      await updatePlanSession(session.id, updates);
      const topicTitle = updates.title;
      const topicMetadata = updates.metadata;
      if (
        typeof topicTitle === "string" &&
        topicMetadata !== undefined &&
        Object.keys(updates).every((key) => key === "title" || key === "metadata")
      ) {
        setPlans((current) =>
          current.map((plan) => ({
            ...plan,
            sessions: plan.sessions.map((currentSession) =>
              currentSession.id === session.id
                ? { ...currentSession, title: topicTitle, metadata: topicMetadata }
                : currentSession
            ),
          }))
        );
      } else {
        await loadPlans();
      }
    } catch (saveError) {
      console.error(saveError);
      setError("Unable to update this session.");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleToggleFavorite = async (entry: Entry) => {
    if (favoriteSavingIds.has(entry.id)) return;
    setFavoriteSavingIds((current) => new Set(current).add(entry.id));
    setError(null);
    const nextMetadata = { ...entry.metadata, favorite: entry.metadata.favorite !== true };

    try {
      await updateEntry(entry.id, { metadata: nextMetadata });
      setPlans((current) =>
        current.map((plan) =>
          plan.entry.id === entry.id
            ? { ...plan, entry: { ...plan.entry, metadata: nextMetadata } }
            : plan
        )
      );
    } catch (saveError) {
      console.error(saveError);
      setError("Unable to update favorite.");
    } finally {
      setFavoriteSavingIds((current) => {
        const next = new Set(current);
        next.delete(entry.id);
        return next;
      });
    }
  };

  const handleDeleteSession = async (session: PlanSession) => {
    const confirmed = window.confirm("Delete this goal session? This cannot be undone.");
    if (!confirmed) return;
    setUpdatingId(session.id);
    try {
      await deletePlanSession(session);
      await loadPlans();
    } catch (saveError) {
      console.error(saveError);
      setError("Unable to delete this session.");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteGoal = async (entry: Entry) => {
    if (!window.confirm(`Delete "${entry.title}" and all its sessions and history? This cannot be undone.`)) return;
    setDeletingGoalId(entry.id);
    setError(null);
    try {
      await deleteEntry(entry.id);
      setPlans((current) => current.filter((plan) => plan.entry.id !== entry.id));
    } catch (deleteError) {
      console.error(deleteError);
      setError("Unable to delete this goal.");
    } finally {
      setDeletingGoalId(null);
    }
  };

  const togglePlan = (entryId: string) => {
    setExpandedPlanIds((current) => {
      const next = new Set(current);
      if (next.has(entryId)) {
        next.delete(entryId);
      } else {
        next.add(entryId);
      }
      return next;
    });
  };

  if (loading) {
    return (
      <section className="rounded-2xl border border-stone-200 bg-white p-10 text-center text-sm text-stone-500 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-400">
        Loading goals...
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-stone-950 dark:text-stone-50">Goals</h2>
          <p className="text-sm text-stone-500 dark:text-stone-400">Track repeated learning, habits, and practice sessions.</p>
        </div>
        <Link
          to="/add?category=Learning"
          className="inline-flex h-10 items-center justify-center rounded-lg bg-stone-100 px-4 text-sm font-medium text-stone-950 transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-400 dark:bg-stone-100 dark:text-stone-950 dark:hover:bg-white"
        >
          Add Goal
        </Link>
      </div>

      {error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200">
          {error}
        </div>
      ) : null}

      {planSummaries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-200 bg-white p-10 text-center dark:border-white/10 dark:bg-white/[0.04]">
          <h3 className="text-lg font-semibold text-stone-950 dark:text-stone-50">No goals yet</h3>
          <p className="mt-2 text-sm text-stone-500 dark:text-stone-400">Create a Goal to generate scheduled sessions.</p>
        </div>
      ) : (
        <div className="grid gap-5">
          {planSummaries.map(({ entry, sessions, metrics }) => {
            const expanded = expandedPlanIds.has(entry.id);
            const due = getPlanDueCopy(entry, metrics.nextSession);
            const planStatus = getPlanStatus(entry.metadata);
            const dateRange = getPlanDateRange(entry);
            const scheduledWeekdays = getScheduledWeekdayLabels(entry.metadata.schedule_config);

            return (
              <article id={`goal-${entry.id}`} key={entry.id} className="scroll-mt-24 rounded-2xl border border-stone-200 bg-white shadow-sm dark:border-white/10 dark:bg-white/[0.04]">
                <div className="flex flex-wrap items-center justify-between gap-4 p-5">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <button
                      type="button"
                      className="mt-1 shrink-0 text-left"
                      onClick={() => togglePlan(entry.id)}
                      aria-expanded={expanded}
                      aria-label={`${expanded ? "Collapse" : "Expand"} ${entry.title}`}
                    >
                      <ChevronDown
                        className={`h-4 w-4 text-stone-500 transition dark:text-stone-400 ${
                          expanded ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    <div className="min-w-0">
                      <p className="text-xs uppercase tracking-[0.18em] text-stone-700 dark:text-stone-200">
                        {entry.area} / {getPlanCategoryLabel(entry)}
                      </p>
                      <div className="mt-2 flex min-w-0 items-center gap-2">
                        <button
                          type="button"
                          className="flex min-w-0 flex-1 flex-col items-start gap-2 text-left sm:flex-row sm:items-center"
                          onClick={() => togglePlan(entry.id)}
                          aria-expanded={expanded}
                        >
                          <span className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
                            <span className="min-w-0 truncate text-xl font-semibold text-stone-950 dark:text-stone-50">
                              {entry.title}
                            </span>
                            {scheduledWeekdays.length > 0 ? (
                              <span className="shrink-0 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-medium text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
                                {scheduledWeekdays.join(", ")}
                              </span>
                            ) : null}
                          </span>
                          {dateRange ? (
                            <span className="shrink-0 rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-medium text-stone-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-300">
                              {dateRange}
                            </span>
                          ) : null}
                        </button>
                        <button
                          type="button"
                          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition disabled:cursor-wait disabled:opacity-60 ${
                            entry.metadata.favorite === true
                              ? "border-amber-300 bg-amber-50 text-amber-600 dark:border-amber-300/50 dark:bg-amber-300/10 dark:text-amber-200"
                              : "border-stone-300 text-stone-500 hover:border-amber-300 hover:text-amber-600 dark:border-white/15 dark:text-stone-400 dark:hover:border-amber-300/50 dark:hover:text-amber-200"
                          }`}
                          disabled={favoriteSavingIds.has(entry.id)}
                          onClick={() => void handleToggleFavorite(entry)}
                          aria-label={entry.metadata.favorite === true ? `Remove ${entry.title} from favorites` : `Add ${entry.title} to favorites`}
                          title={entry.metadata.favorite === true ? "Remove from favorites" : "Add to favorites"}
                        >
                          <Star className={`h-4 w-4 ${entry.metadata.favorite === true ? "fill-current" : ""}`} />
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className={`rounded-xl border px-2.5 py-1.5 text-xs ${getToneClasses(due.tone)}`}>
                    <p className="font-medium leading-tight">{due.label}</p>
                    <p className="mt-0.5 text-[11px] leading-tight opacity-70">{due.detail}</p>
                  </div>
                  <HeaderMetrics
                    metrics={metrics}
                    entryId={entry.id}
                    title={entry.title}
                    onDelete={() => void handleDeleteGoal(entry)}
                    deleting={deletingGoalId === entry.id}
                  />
                </div>
                {expanded ? (
                  <div className="border-t border-stone-200 p-5 dark:border-white/10">
                    <PlanCalendar
                      sessions={sessions}
                      planTitle={entry.title}
                      topics={
                        Array.isArray(entry.metadata.topics)
                          ? entry.metadata.topics.filter((topic): topic is string => typeof topic === "string")
                          : []
                      }
                      readOnly={isPlanStatusReadOnly(planStatus)}
                      readOnlyMessage={
                        planStatus === "paused"
                          ? "Session actions are disabled while this plan is paused."
                          : planStatus === "completed"
                            ? "This plan is completed; session history is read-only."
                            : undefined
                      }
                      updatingId={updatingId}
                      onMarkDone={(session, effortLevel) => void handleSetStatus(session, "completed", effortLevel)}
                      onMarkMissed={(session) => void handleSetStatus(session, "missed")}
                      onUpdateSession={(session, updates) => void handleUpdateSession(session, updates)}
                      onDeleteSession={(session) => void handleDeleteSession(session)}
                    />
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
