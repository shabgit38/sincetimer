import { differenceInCalendarDays, parseISO } from "date-fns";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ExternalLink, Info, MessageSquarePlus, Plus, Save as SaveIcon, Star, X } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/currency";
import { getLatestLoggedPrice } from "@/lib/subscriptions";
import { sortDashboardEntries, type DashboardSortOption } from "@/lib/dashboardSort";
import {
  selectDashboardReadingEntries,
  sortUnscheduledDashboardEntries,
} from "@/lib/dashboardSectionRules";
import {
  getCurrentWeekWindow,
  getWeeklyItemCounts,
  isDateWithinCurrentWeek,
  type WeeklyActivity,
  type WeeklyItemCounts,
} from "@/lib/weeklyStatus";
import { computeTimeSummary, formatYearMonthDayDuration } from "@/lib/timeUtils";
import { isEntryPaused } from "@/lib/entryPause";
import {
  getTaskCompletedAt,
  getTaskStatus,
  isTaskEntry,
  type TaskStatus,
} from "@/lib/taskStatus";
import { getReadingBooks } from "@/lib/readingBooks";
import {
  getAllEntries,
  getAreas,
  getCategories,
  getHistoryMonths,
  getHistoryForEntries,
  insertArea,
  insertCategory,
  logEntryAgain,
  renameArea,
  renameCategory,
  updateTaskStatus,
  updateEntry,
} from "@/lib/db";
import { getAllPlanSessions, getPlanMetrics, updatePlanSessionStatus } from "@/lib/plans";
import { isPlanEntry } from "@/lib/entryClassification";
import { APP_NAME } from "@/lib/appName";
import TaskCompletionControl from "@/components/dashboard/TaskCompletionControl";
import {
  formatDeletionCountdown,
  getHistoryRetentionWarnings,
  groupRetentionWarningsByEntry,
} from "@/lib/historyRetention";
import type { Entry, EntryOption, HistoryItem } from "@/types/entry";
import type { PlanEffortLevel, PlanSession, PlanSessionStatus } from "@/types/plan";

type SortOption = DashboardSortOption;
type ManagedKind = "area" | "category";
type ReadingStatus = "to_read" | "reading" | "done";
type HistoryRetentionChoice = "app_default" | "forever";
type DashboardProps = {
  searchQuery?: string;
};

function formatOptionLabel(value: string) {
  return value
    .split(" ")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join(" ");
}

function PencilIcon() {
  return (
    <svg
      aria-hidden="true"
      className="h-3.5 w-3.5"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

type AddOptionControlProps = {
  active: boolean;
  onCancel: () => void;
  onSave: (name: string) => Promise<void>;
};

function AddOptionControl({ active, onCancel, onSave }: AddOptionControlProps) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  if (!active) {
    return null;
  }

  const save = async () => {
    const nextName = name.trim();
    if (!nextName) return;
    setSaving(true);
    try {
      await onSave(nextName);
      setName("");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="flex items-center gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        className="h-8 w-36 rounded-lg border border-stone-300 bg-white px-2 text-sm text-stone-700 outline-none"
        autoFocus
      />
      <Button size="sm" className="w-8 !px-0" type="submit" disabled={saving || !name.trim()} title="Save new item" aria-label="Save new item">
        <SaveIcon className="h-4 w-4" />
      </Button>
      <Button
        size="sm"
        className="w-8 !px-0"
        variant="ghost"
        type="button"
        disabled={saving}
        title="Cancel adding item"
        aria-label="Cancel adding item"
        onClick={() => {
          setName("");
          onCancel();
        }}
      >
        <X className="h-4 w-4" />
      </Button>
    </form>
  );
}

type ManagedOptionDropdownProps = {
  label: string;
  allLabel: string;
  value: string;
  options: EntryOption[];
  adding: boolean;
  onSelect: (value: string) => void;
  onStartAdding: () => void;
  onCancelAdding: () => void;
  onAdd: (name: string) => Promise<void>;
  onRename: (option: EntryOption, nextName: string) => Promise<void>;
};

function ManagedOptionRow({ active, option, onSelect, onRename }: { active: boolean; option: EntryOption; onSelect: () => void; onRename: (nextName: string) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(option.name);
  const [saving, setSaving] = useState(false);

  useEffect(() => setName(option.name), [option.name]);

  const save = async () => {
    const nextName = name.trim();
    if (!nextName || nextName === option.name) {
      setName(option.name);
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await onRename(nextName);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <form className="flex items-center gap-1 p-1" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <input value={name} onChange={(event) => setName(event.target.value)} className="h-8 min-w-0 flex-1 rounded-md border border-stone-300 bg-white px-2 text-sm text-stone-700 outline-none dark:border-white/15 dark:bg-stone-950 dark:text-stone-100" autoFocus />
        <Button size="sm" className="w-8 !px-0" type="submit" disabled={saving} aria-label={`Save renamed ${option.name}`}><SaveIcon className="h-4 w-4" /></Button>
        <Button size="sm" className="w-8 !px-0" variant="ghost" type="button" disabled={saving} onClick={() => { setName(option.name); setEditing(false); }} aria-label="Cancel renaming"><X className="h-4 w-4" /></Button>
      </form>
    );
  }

  return (
    <div className="group flex items-center rounded-lg hover:bg-stone-100 dark:hover:bg-white/[0.06]">
      <button type="button" className={`min-w-0 flex-1 px-3 py-2 text-left text-sm ${active ? "font-semibold text-stone-950 dark:text-white" : "text-stone-700 dark:text-stone-200"}`} onClick={onSelect}>
        <span className="mr-2 inline-block w-3">{active ? "✓" : ""}</span>{formatOptionLabel(option.name)}
      </button>
      <button type="button" className="mr-1 grid h-8 w-8 place-items-center rounded-md text-stone-400 opacity-50 transition hover:bg-white hover:text-stone-900 group-hover:opacity-100 focus:opacity-100 dark:hover:bg-white/10 dark:hover:text-white" onClick={() => setEditing(true)} aria-label={`Rename ${option.name}`} title={`Rename ${option.name}`}><PencilIcon /></button>
    </div>
  );
}

function ManagedOptionDropdown({ label, allLabel, value, options, adding, onSelect, onStartAdding, onCancelAdding, onAdd, onRename }: ManagedOptionDropdownProps) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-700 dark:text-stone-200">{label}</p>
      <details className="group/dropdown relative mt-3">
        <summary className="flex h-10 cursor-pointer list-none items-center justify-between rounded-lg border border-stone-200 bg-white px-3 text-sm text-stone-700 outline-none transition hover:border-stone-300 dark:border-white/10 dark:bg-stone-950 dark:text-stone-200 dark:hover:border-white/20">
          <span>{value === "all" ? allLabel : formatOptionLabel(value)}</span>
          <ChevronDown className="h-4 w-4 transition group-open/dropdown:rotate-180" />
        </summary>
        <div className="absolute left-0 right-0 z-30 mt-2 rounded-xl border border-stone-200 bg-white p-1.5 shadow-xl dark:border-white/10 dark:bg-stone-900">
          <button type="button" className={`w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-stone-100 dark:hover:bg-white/[0.06] ${value === "all" ? "font-semibold text-stone-950 dark:text-white" : "text-stone-700 dark:text-stone-200"}`} onClick={() => onSelect("all")}>
            <span className="mr-2 inline-block w-3">{value === "all" ? "✓" : ""}</span>{allLabel}
          </button>
          <div className="max-h-64 overflow-y-auto py-1">
            {options.map((option) => <ManagedOptionRow key={option.id} active={value === option.name} option={option} onSelect={() => onSelect(option.name)} onRename={(nextName) => onRename(option, nextName)} />)}
          </div>
          <div className="border-t border-stone-200 pt-1 dark:border-white/10">
            {adding ? <AddOptionControl active onCancel={onCancelAdding} onSave={onAdd} /> : (
              <button type="button" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-white/[0.06]" onClick={onStartAdding}><Plus className="h-4 w-4" />Add new {label.toLocaleLowerCase().replace(/s$/, "")}</button>
            )}
          </div>
        </div>
      </details>
    </div>
  );
}

type EntryGroup = {
  title: string;
  description: string;
  entries: Entry[];
};

type SectionTone = "favorite" | "reading" | "overdue" | "today" | "soon" | "recent" | "neutral";

const sectionToneClasses: Record<
  SectionTone,
  {
    shell: string;
    header: string;
    count: string;
    chevron: string;
  }
> = {
  favorite: {
    shell: "!border-amber-400/35 dark:!border-amber-400/35 dark:bg-[#2a2212]/80",
    header: "!border-amber-400/35 !bg-amber-400/35 dark:!border-amber-400/25 dark:!bg-amber-400/10 dark:hover:!bg-amber-400/15",
    count: "dark:border-amber-300/30 dark:bg-amber-300/10 dark:text-amber-100",
    chevron: "dark:text-amber-200",
  },
  reading: {
    shell: "!border-[#ff8080]/50 dark:!border-[#ffb5b2]/35 dark:bg-rose-950/10",
    header: "!border-[#ff8080]/50 !bg-[#ff8080]/50 dark:!border-[#ffb5b2]/50 dark:!bg-[#ffb5b2]/10 dark:hover:!bg-[#ffb5b2]/15",
    count: "!border-[#ff8080] bg-[#ffb5b2]/15 text-rose-800 dark:!border-[#ffb5b2]/50 dark:bg-[#ffb5b2]/15 dark:text-rose-100",
    chevron: "text-rose-600 dark:text-rose-200",
  },
  overdue: {
    shell: "!border-rose-400/30 dark:!border-rose-400/30 dark:bg-rose-950/20",
    header: "!border-rose-400/30 !bg-rose-400/30 dark:!border-rose-400/20 dark:!bg-rose-400/8 dark:hover:!bg-rose-400/12",
    count: "dark:border-rose-300/25 dark:bg-rose-300/10 dark:text-rose-100",
    chevron: "dark:text-rose-200",
  },
  today: {
    shell: "!border-emerald-400/30 dark:!border-emerald-400/30 dark:bg-emerald-950/15",
    header: "!border-emerald-400/30 !bg-emerald-400/30 dark:!border-emerald-400/20 dark:!bg-emerald-400/8 dark:hover:!bg-emerald-400/12",
    count: "dark:border-emerald-300/25 dark:bg-emerald-300/10 dark:text-emerald-100",
    chevron: "dark:text-emerald-200",
  },
  soon: {
    shell: "!border-orange-400/30 dark:!border-orange-400/28 dark:bg-orange-950/15",
    header: "!border-orange-400/30 !bg-orange-400/30 dark:!border-orange-400/20 dark:!bg-orange-400/8 dark:hover:!bg-orange-400/12",
    count: "dark:border-orange-300/25 dark:bg-orange-300/10 dark:text-orange-100",
    chevron: "dark:text-orange-200",
  },
  recent: {
    shell: "!border-violet-400/30 dark:!border-violet-400/25 dark:bg-violet-950/12",
    header: "!border-violet-400/30 !bg-violet-400/30 dark:!border-violet-400/18 dark:!bg-violet-400/8 dark:hover:!bg-violet-400/12",
    count: "dark:border-violet-300/20 dark:bg-violet-300/10 dark:text-violet-100",
    chevron: "dark:text-violet-200",
  },
  neutral: {
    shell: "!border-stone-400/30 dark:!border-white/10 dark:bg-white/[0.04]",
    header: "!border-stone-400/30 !bg-stone-400/30 dark:!border-white/10 dark:!bg-white/[0.04] dark:hover:!bg-white/[0.07]",
    count: "dark:border-white/10 dark:text-stone-300",
    chevron: "dark:text-stone-400",
  },
};

function getSectionTone(title: string): SectionTone {
  if (title === "Favorites") return "favorite";
  if (title === "Reading list") return "reading";
  if (title === "Overdue") return "overdue";
  if (title === "Today" || title === "Needs attention") return "today";
  if (title === "Due soon" || title === "Upcoming") return "soon";
  if (title === "Recently completed") return "recent";
  return "neutral";
}

function HistoryRetentionControl({
  entry,
  saving,
  onSave,
}: {
  entry: Entry;
  saving: boolean;
  onSave: (entry: Entry, choice: HistoryRetentionChoice) => void;
}) {
  const choice = entry.metadata.history_retention_choice;
  if (
    choice === "app_default" ||
    choice === "forever" ||
    entry.metadata.keep_history_forever === true
  ) {
    return null;
  }

  return (
    <select
      className="h-7 max-w-36 cursor-pointer rounded-lg border border-stone-300 bg-white px-2 text-[11px] text-stone-700 outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-200 disabled:cursor-wait disabled:opacity-70 dark:border-white/20 dark:bg-stone-900 dark:text-stone-100"
      value=""
      disabled={saving}
      onChange={(event) => {
        const selected = event.target.value;
        if (selected === "app_default" || selected === "forever") onSave(entry, selected);
      }}
      aria-label={`Set history retention for ${entry.title}`}
    >
      <option value="" disabled>Set retention...</option>
      <option value="app_default">Use app setting</option>
      <option value="forever">Keep forever</option>
    </select>
  );
}

function getBooleanMetadata(entry: Entry, key: string) {
  return entry.metadata[key] === true;
}

function getNumberMetadata(entry: Entry, key: string) {
  return typeof entry.metadata[key] === "number" ? entry.metadata[key] : 0;
}

function getStringMetadata(entry: Entry, key: string) {
  return typeof entry.metadata[key] === "string" ? entry.metadata[key] : "";
}

function flattenSearchValue(value: unknown): string[] {
  if (value === null || value === undefined) return [];
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return [String(value)];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item) => flattenSearchValue(item));
  }
  if (typeof value === "object") {
    return Object.values(value as Record<string, unknown>).flatMap((item) => flattenSearchValue(item));
  }
  return [];
}

function getEntrySearchText(entry: Entry) {
  return [
    entry.title,
    entry.area,
    entry.category,
    entry.entry_date,
    entry.next_due_date,
    entry.repeat_interval_days,
    entry.price,
    entry.notes,
    entry.reminder_enabled,
    entry.reminder_time,
    entry.created_at,
    entry.updated_at,
    ...flattenSearchValue(entry.metadata),
  ]
    .filter((value) => value !== null && value !== undefined)
    .join(" ")
    .toLocaleLowerCase();
}

function formatShortDuration(entryDate: string) {
  return formatYearMonthDayDuration(entryDate)
    .replace(/\byears?\b/g, "y")
    .replace(/\bmonths?\b/g, "mo")
    .replace(/\bdays?\b/g, "d");
}

function getAddEntryPath(area: string, category: string) {
  const params = new URLSearchParams();
  if (area !== "all") params.set("area", area);
  if (category !== "all") params.set("category", category);
  const query = params.toString();
  return query ? `/add?${query}` : "/add";
}

function formatCompletedDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
}

function getDateInputValue(date: Date = new Date()) {
  const localDate = new Date(date);
  localDate.setMinutes(localDate.getMinutes() - localDate.getTimezoneOffset());
  return localDate.toISOString().slice(0, 10);
}

function getPlanTypeLabel(value: unknown) {
  if (value === "habit") return "Habit";
  if (value === "practice") return "Practice";
  return "Learning";
}

function getEntryAreaCategoryLabel(entry: Entry) {
  if (isPlanEntry(entry)) {
    return `${formatOptionLabel(entry.area)} / ${entry.category.toLocaleLowerCase() === "plan" ? getPlanTypeLabel(entry.metadata.plan_type) : formatOptionLabel(entry.category)}`;
  }
  return `${formatOptionLabel(entry.area)} / ${formatOptionLabel(entry.category)}`;
}

function isReadingEntry(entry: Entry) {
  return entry.category.toLocaleLowerCase() === "reading";
}

function isSubscriptionEntry(entry: Entry) {
  return entry.category.trim().toLocaleLowerCase().replace(/[_-]+/g, " ") === "subscription";
}

function getLatestLogDatesByEntryId(history: HistoryItem[]) {
  return history.reduce<Record<string, string>>((latestByEntryId, record) => {
    const current = latestByEntryId[record.entry_id];
    if (!current || new Date(record.logged_date) > new Date(current)) {
      latestByEntryId[record.entry_id] = record.logged_date;
    }
    return latestByEntryId;
  }, {});
}

function getReadingStatus(entry: Entry): ReadingStatus {
  return entry.metadata.reading_status === "reading" || entry.metadata.reading_status === "done"
    ? entry.metadata.reading_status
    : "to_read";
}

function getDaysSinceReading(entry: Entry) {
  if (getReadingStatus(entry) !== "reading") return null;

  const startedDate = getStringMetadata(entry, "reading_started_date");
  if (!startedDate) return null;

  const days = differenceInCalendarDays(new Date(), parseISO(startedDate));
  return Number.isFinite(days) ? Math.max(0, days) : null;
}

function getReadingStatusChipClass(status: string) {
  if (status === "done") {
    return "border border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-300/70 dark:bg-emerald-300 dark:text-emerald-950";
  }
  if (status === "reading") {
    return "border border-sky-300 bg-sky-100 text-sky-900 dark:border-sky-300/70 dark:bg-sky-300 dark:text-sky-950";
  }
  return "border border-stone-300 bg-stone-100 text-stone-800 dark:border-white/20 dark:bg-white/[0.12] dark:text-stone-100";
}

function getDashboardEntryDueDate(entry: Entry, planSessionsByEntryId: Map<string, PlanSession[]>) {
  if (isPlanEntry(entry)) {
    if (entry.metadata.plan_status === "paused" || entry.metadata.plan_status === "completed") return null;
    return getNextScheduledPlanSession(planSessionsByEntryId.get(entry.id) ?? [])?.session_date ?? null;
  }
  return entry.next_due_date ?? null;
}

function sortDashboardGroup(
  entries: Entry[],
  planSessionsByEntryId: Map<string, PlanSession[]>,
  sortOption: SortOption
) {
  return sortDashboardEntries(
    entries,
    sortOption,
    (entry) => getDashboardEntryDueDate(entry, planSessionsByEntryId)
  );
}

function getNextScheduledPlanSession(sessions: PlanSession[]) {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const sorted = sessions
    .filter((session) => session.status === "scheduled")
    .sort((a, b) => new Date(a.session_date).getTime() - new Date(b.session_date).getTime());

  return sorted.find((session) => new Date(session.session_date) >= now) ?? sorted[0] ?? null;
}

function getLatestCompletedPlanSessionDate(sessions: PlanSession[]) {
  return sessions
    .filter((session) => session.status === "completed")
    .map((session) => session.completed_at ?? session.session_date)
    .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0] ?? null;
}

function isPlanSessionActionable(session: PlanSession) {
  const summary = computeTimeSummary(new Date().toISOString(), session.session_date);
  return summary.isOverdue || summary.nextDueIn === 0;
}

function getDueCopy(entry: Entry) {
  const summary = computeTimeSummary(entry.entry_date, entry.next_due_date);
  if (isPlanEntry(entry) && entry.metadata.plan_status === "paused") {
    return {
      tone: "neutral",
      label: "Plan paused",
      detail: "Sessions are on hold",
      summary,
    };
  }
  if (isPlanEntry(entry) && entry.metadata.plan_status === "completed") {
    return {
      tone: "neutral",
      label: "Plan completed",
      detail: "Remaining sessions skipped",
      summary,
    };
  }
  if (isEntryPaused(entry.metadata)) {
    return {
      tone: "neutral",
      label: "Paused",
      detail: "Paused",
      summary,
    };
  }
  if (!entry.next_due_date) {
    return {
      tone: "neutral",
      label: "No due date",
      detail: "Tracked as memory",
      summary,
    };
  }
  if (summary.isOverdue) {
    return {
      tone: "overdue",
      label: `${Math.abs(summary.nextDueIn ?? 0)} days overdue`,
      detail: "Needs attention",
      summary,
    };
  }
  if (summary.nextDueIn === 0) {
    return {
      tone: "today",
      label: "Due today",
      detail: "Ready to log",
      summary,
    };
  }
  if (summary.nextDueIn === 1) {
    return {
      tone: "soon",
      label: "Due tomorrow",
      detail: "Coming up",
      summary,
    };
  }
  if ((summary.nextDueIn ?? 0) <= 7) {
    return {
      tone: "soon",
      label: `Due in ${summary.nextDueIn} days`,
      detail: "Coming up",
      summary,
    };
  }
  return {
    tone: "normal",
    label: `Due in ${summary.nextDueIn} days`,
    detail: "On track",
    summary,
  };
}

function getToneClasses(tone: string, favoriteLightTone = false) {
  if (favoriteLightTone && tone === "normal") {
    return "border-amber-100 bg-amber-50/70 text-amber-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-300";
  }
  if (tone === "overdue") return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200";
  if (tone === "today") return "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200";
  if (tone === "soon") return "border-amber-100 bg-amber-50/70 text-amber-700 dark:border-amber-500/20 dark:bg-amber-950/20 dark:text-amber-200";
  return "border-stone-200 bg-stone-50 text-stone-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-300";
}

function CompactDashboardListItem({
  entry,
  planSessions = [],
  latestSubscriptionLogDate,
  weeklyItemCounts,
  onOpen,
  onToggleFavorite,
  onMarkDone,
  doneDate,
  donePrice,
  onDoneDateChange,
  onDonePriceChange,
  onSetPlanSessionStatus,
  onSetTaskStatus,
  onSetHistoryRetention,
  favoriteSaving,
  entryDoneSaving,
  planSessionSaving,
  taskStatusSaving,
  taskStatus,
  historyRetentionSaving,
  actionExpanded,
  onToggleAction,
  accent = "neutral",
}: {
  entry: Entry;
  planSessions?: PlanSession[];
  latestSubscriptionLogDate?: string;
  weeklyItemCounts?: WeeklyItemCounts;
  onOpen: () => void;
  onToggleFavorite: () => void;
  onMarkDone: () => void;
  doneDate: string;
  donePrice: string;
  onDoneDateChange: (date: string) => void;
  onDonePriceChange: (price: string) => void;
  onSetPlanSessionStatus: (session: PlanSession, status: PlanSessionStatus, effortLevel?: PlanEffortLevel) => void;
  onSetTaskStatus: (entry: Entry, status: TaskStatus) => void;
  onSetHistoryRetention: (entry: Entry, choice: HistoryRetentionChoice) => void;
  favoriteSaving: boolean;
  entryDoneSaving: boolean;
  planSessionSaving: boolean;
  taskStatusSaving: boolean;
  taskStatus: TaskStatus;
  historyRetentionSaving: boolean;
  actionExpanded: boolean;
  onToggleAction: () => void;
  accent?: SectionTone;
}) {
  const isPurchase = entry.category.toLocaleLowerCase() === "purchase";
  const isSubscription = isSubscriptionEntry(entry);
  const isPlan = isPlanEntry(entry);
  const isTask = isTaskEntry(entry);
  const isCompletedTask = isTask && taskStatus === "completed";
  const taskCompletedAtValue = getTaskCompletedAt(entry.metadata, latestSubscriptionLogDate);
  const taskCompletedAt =
    isCompletedTask && taskCompletedAtValue && Number.isFinite(Date.parse(taskCompletedAtValue))
      ? formatCompletedDate(taskCompletedAtValue)
      : null;
  const isFavorite = getBooleanMetadata(entry, "favorite");
  const planSession = isPlan ? getNextScheduledPlanSession(planSessions) : null;
  const planLastDoneDate = isPlan ? getLatestCompletedPlanSessionDate(planSessions) : null;
  const dueEntry = isPlan ? { ...entry, next_due_date: planSession?.session_date ?? null } : entry;
  const due = getDueCopy(dueEntry);
  const canActOnPlanSession = Boolean(
    planSession &&
      entry.metadata.plan_status !== "paused" &&
      entry.metadata.plan_status !== "completed" &&
      isPlanSessionActionable(planSession)
  );
  const completedCount = getNumberMetadata(entry, "completed_count");
  const goalMetrics = isPlan ? getPlanMetrics(planSessions) : null;
  const durationDate = isSubscription
    ? latestSubscriptionLogDate ?? entry.entry_date
    : isPlan && planLastDoneDate
      ? planLastDoneDate
      : entry.entry_date;
  const durationLabel = isSubscription
    ? "since latest payment"
    : isPlan
      ? planLastDoneDate
        ? "since last done"
        : "since start"
      : "since last logged";
  const durationDescription = `${formatYearMonthDayDuration(durationDate)} (${durationLabel})`;
  const latestCompletedDate = isPlan ? planLastDoneDate : latestSubscriptionLogDate ?? null;
  const borderClass = {
    favorite: "!border-amber-400/35 dark:!border-amber-400/25",
    reading: "!border-[#ff8080]/50 dark:!border-[#ffb5b2]/35",
    overdue: "!border-rose-400/30 dark:!border-white/10",
    today: "!border-emerald-400/30 dark:!border-white/10",
    soon: "!border-orange-400/30 dark:!border-white/10",
    recent: "!border-violet-400/30 dark:!border-white/10",
    neutral: "!border-stone-400/30 dark:!border-white/10",
  }[accent];

  return (
    <li className={`border-b py-2 last:border-b-0 sm:py-1.5 ${borderClass}`}>
      <div className="relative flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
        <button
          type="button"
          className={`absolute right-0 top-0 grid h-7 w-7 shrink-0 place-items-center rounded-lg border transition disabled:cursor-not-allowed disabled:opacity-60 sm:static ${
            isFavorite
              ? "border-amber-300 bg-amber-50 text-amber-600 shadow-[0_0_0_1px_rgb(245_158_11_/_0.18)] hover:border-amber-400 hover:bg-amber-100 dark:border-amber-300/75 dark:bg-amber-200/18 dark:text-amber-300 dark:shadow-[0_0_0_1px_rgb(251_191_36_/_0.25)] dark:hover:border-amber-100 dark:hover:bg-amber-200/24 dark:hover:text-amber-200"
              : "border-stone-200 bg-stone-50 text-stone-400 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-stone-500 dark:hover:border-amber-300/60 dark:hover:bg-amber-300/10 dark:hover:text-amber-200"
          }`}
          disabled={favoriteSaving}
          onClick={(event) => {
            event.stopPropagation();
            onToggleFavorite();
          }}
          aria-label={isFavorite ? `Remove ${entry.title} from favorites` : `Add ${entry.title} to favorites`}
          title={isFavorite ? "Remove from favorites" : "Add to favorites"}
        >
          <Star className={`h-3.5 w-3.5 ${isFavorite ? "fill-current" : ""}`} />
        </button>

        <button type="button" className="min-w-0 flex-1 pr-9 text-left sm:pr-0" onClick={onOpen}>
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
            <h4 className="min-w-0 max-w-full break-words text-base font-medium leading-snug text-stone-950 sm:truncate dark:text-stone-50">
              {entry.title}
            </h4>
            <span
              className="text-[11px] text-stone-500 dark:text-stone-400"
              aria-label={durationDescription}
              title={durationDescription}
            >
              {formatShortDuration(durationDate)}
            </span>
          </div>
        </button>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px] sm:shrink-0 sm:justify-end">
          {!isCompletedTask && (entry.next_due_date || isPlan || isEntryPaused(entry.metadata)) ? (
            <span className={`rounded-xl border px-2 py-1 text-[11px] font-medium ${getToneClasses(due.tone, accent === "favorite")}`}>
              {due.label}
            </span>
          ) : null}
          {isPlan && planSession && canActOnPlanSession ? (
            <div className="flex flex-wrap items-center justify-end gap-1">
              <select
                className="h-7 cursor-pointer rounded-lg border border-stone-300 bg-white px-2 py-0 text-[11px] text-stone-700 outline-none transition hover:border-stone-400 focus:border-stone-500 focus:ring-2 focus:ring-stone-200 disabled:cursor-wait disabled:opacity-70 dark:border-white/20 dark:bg-stone-900 dark:text-stone-100 dark:hover:border-white/35 dark:focus:border-stone-300 dark:focus:ring-white/10"
                value=""
                disabled={planSessionSaving}
                onChange={(event) => {
                  if (event.target.value) {
                    onSetPlanSessionStatus(planSession, "completed", event.target.value as PlanEffortLevel);
                  }
                }}
                aria-label={`Complete ${planSession.title} with an effort level`}
              >
                <option value="" disabled>Done</option>
                <option value="mvp">MVP</option>
                <option value="normal">Normal</option>
                <option value="deep">Deep</option>
              </select>
              <span
                className="grid h-7 w-7 place-items-center text-stone-500 dark:text-stone-400"
                title="MVP: Watch 20 min · Normal: 40 min + notes · Deep: 60–90 min + problems"
                aria-label="Effort levels: MVP means watch 20 minutes; Normal means 40 minutes plus notes; Deep means 60 to 90 minutes plus problems."
              >
                <Info className="h-3.5 w-3.5" />
              </span>
            </div>
          ) : null}
          {!isTask && !isPlan && completedCount > 0 && !isPurchase && accent === "neutral" && latestCompletedDate ? (
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-200">
              Completed · {formatCompletedDate(latestCompletedDate)}
            </span>
          ) : null}
          {weeklyItemCounts && weeklyItemCounts.scheduled > 0 ? (
            <span className={`rounded-full px-2 py-0.5 font-medium ${
              weeklyItemCounts.missed > 0
                ? "bg-rose-50 text-rose-700 dark:bg-rose-400/10 dark:text-rose-200"
                : "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-200"
            }`}>
              {weeklyItemCounts.completed}/{weeklyItemCounts.scheduled} this week
            </span>
          ) : null}
          {isPlan && goalMetrics ? (
            <span className="rounded-xl border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
              {goalMetrics.completionRate}% · {goalMetrics.completed}/{goalMetrics.total}
            </span>
          ) : null}
          {isPurchase && entry.price !== null ? (
            <span className="rounded-full bg-stone-100 px-2 py-0.5 font-medium text-stone-600 dark:bg-white/[0.06] dark:text-stone-300">
              {formatMoney(entry.price, entry.metadata.currency)}
            </span>
          ) : null}
          {isTask ? (
            <TaskCompletionControl
              completed={isCompletedTask}
              completedAt={taskCompletedAt}
              saving={taskStatusSaving}
              onToggle={() => onSetTaskStatus(entry, isCompletedTask ? "active" : "completed")}
            />
          ) : null}
          {!isTask && !isPlan && (due.tone === "overdue" || due.tone === "today") ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[11px]"
              disabled={entryDoneSaving}
              onClick={onToggleAction}
            >
              Done
            </Button>
          ) : null}
          <span className="rounded-full border border-transparent bg-stone-50 px-2 py-0.5 text-[10px] font-medium text-stone-500 dark:border-white/10 dark:bg-white/[0.05] dark:text-stone-400">
            {getEntryAreaCategoryLabel(entry)}
          </span>
          <HistoryRetentionControl
            entry={entry}
            saving={historyRetentionSaving}
            onSave={onSetHistoryRetention}
          />
        </div>
      </div>
      {actionExpanded && (due.tone === "overdue" || due.tone === "today") && !isPlan && !isTask ? (
        <div className="mt-2 flex justify-end gap-2">
          <input
            type="date"
            value={doneDate}
            onChange={(event) => onDoneDateChange(event.target.value)}
            className="h-8 rounded-lg border border-stone-300 bg-white px-2 text-xs text-stone-700 focus:border-stone-500 focus:outline-none focus:ring-2 focus:ring-stone-200 dark:border-white/20 dark:bg-stone-900 dark:text-stone-100 dark:focus:border-stone-300 dark:focus:ring-white/10"
            aria-label={`Done date for ${entry.title}`}
          />
          {isSubscription ? (
            <input
              type="number"
              min="0"
              step="0.01"
              value={donePrice}
              onChange={(event) => onDonePriceChange(event.target.value)}
              className="h-8 w-24 rounded-lg border border-stone-300 bg-white px-2 text-xs text-stone-700 focus:border-stone-500 focus:outline-none focus:ring-2 focus:ring-stone-200 dark:border-white/20 dark:bg-stone-900 dark:text-stone-100 dark:focus:border-stone-300 dark:focus:ring-white/10"
              aria-label={`Price for ${entry.title}`}
              placeholder="Price"
            />
          ) : null}
          <Button
            size="sm"
            className="h-8 w-8 !px-0"
            disabled={entryDoneSaving || !doneDate || (isSubscription && !donePrice)}
            onClick={onMarkDone}
            title="Save completed entry"
            aria-label="Save completed entry"
          >
            <SaveIcon className="h-4 w-4" />
          </Button>
        </div>
      ) : null}
    </li>
  );
}

function CompactDashboardList({
  entries,
  planSessionsByEntryId,
  latestSubscriptionLogDates,
  weeklyItemCountsByEntryId,
  onOpen,
  onToggleFavorite,
  onMarkDone,
  doneDates,
  donePrices,
  onDoneDateChange,
  onDonePriceChange,
  onSetPlanSessionStatus,
  onSetTaskStatus,
  onSetHistoryRetention,
  favoriteSavingIds,
  entryDoneSavingIds,
  planSessionSavingIds,
  taskStatusSavingIds,
  historyRetentionSavingIds,
  expandedDoneIds,
  onToggleDoneAction,
  accent = "neutral",
}: {
  entries: Entry[];
  planSessionsByEntryId: Map<string, PlanSession[]>;
  latestSubscriptionLogDates: Record<string, string>;
  weeklyItemCountsByEntryId: Map<string, WeeklyItemCounts>;
  onOpen: (entry: Entry) => void;
  onToggleFavorite: (entry: Entry) => void;
  onMarkDone: (entry: Entry) => void;
  doneDates: Record<string, string>;
  donePrices: Record<string, string>;
  onDoneDateChange: (entryId: string, date: string) => void;
  onDonePriceChange: (entryId: string, price: string) => void;
  onSetPlanSessionStatus: (session: PlanSession, status: PlanSessionStatus, effortLevel?: PlanEffortLevel) => void;
  onSetTaskStatus: (entry: Entry, status: TaskStatus) => void;
  onSetHistoryRetention: (entry: Entry, choice: HistoryRetentionChoice) => void;
  favoriteSavingIds: Set<string>;
  entryDoneSavingIds: Set<string>;
  planSessionSavingIds: Set<string>;
  taskStatusSavingIds: Set<string>;
  historyRetentionSavingIds: Set<string>;
  expandedDoneIds: Set<string>;
  onToggleDoneAction: (entryId: string) => void;
  accent?: SectionTone;
}) {
  const shellClass = {
    favorite: "!border-amber-400/35 bg-amber-50/80 dark:!border-amber-400/25 dark:bg-amber-200/10",
    reading: "!border-[#ff8080]/50 bg-white/70 dark:!border-[#ffb5b2]/35 dark:bg-rose-950/10",
    overdue: "!border-rose-400/30 bg-white/70 dark:!border-white/10 dark:bg-white/[0.04]",
    today: "!border-emerald-400/30 bg-white/70 dark:!border-white/10 dark:bg-white/[0.04]",
    soon: "!border-orange-400/30 bg-white/70 dark:!border-white/10 dark:bg-white/[0.04]",
    recent: "!border-violet-400/30 bg-white/70 dark:!border-white/10 dark:bg-white/[0.04]",
    neutral: "!border-stone-400/30 bg-white/70 dark:!border-white/10 dark:bg-white/[0.04]",
  }[accent];

  return (
    <div className="p-3">
      <ul className={`rounded-xl border px-3 py-0.5 shadow-sm ${shellClass}`}>
        {entries.map((entry) => (
          <CompactDashboardListItem
            key={entry.id}
            entry={entry}
            planSessions={planSessionsByEntryId.get(entry.id) ?? []}
            latestSubscriptionLogDate={latestSubscriptionLogDates[entry.id]}
            weeklyItemCounts={weeklyItemCountsByEntryId.get(entry.id)}
            onOpen={() => onOpen(entry)}
            onToggleFavorite={() => onToggleFavorite(entry)}
            onMarkDone={() => onMarkDone(entry)}
            doneDate={doneDates[entry.id] ?? getDateInputValue()}
            donePrice={donePrices[entry.id] ?? ""}
            onDoneDateChange={(date) => onDoneDateChange(entry.id, date)}
            onDonePriceChange={(price) => onDonePriceChange(entry.id, price)}
            onSetPlanSessionStatus={onSetPlanSessionStatus}
            onSetTaskStatus={onSetTaskStatus}
            onSetHistoryRetention={onSetHistoryRetention}
            favoriteSaving={favoriteSavingIds.has(entry.id)}
            entryDoneSaving={entryDoneSavingIds.has(entry.id)}
            planSessionSaving={Boolean(
              getNextScheduledPlanSession(planSessionsByEntryId.get(entry.id) ?? [])?.id &&
                planSessionSavingIds.has(getNextScheduledPlanSession(planSessionsByEntryId.get(entry.id) ?? [])!.id)
            )}
            taskStatusSaving={taskStatusSavingIds.has(entry.id)}
            taskStatus={getTaskStatus(entry.metadata, latestSubscriptionLogDates[entry.id])}
            historyRetentionSaving={historyRetentionSavingIds.has(entry.id)}
            actionExpanded={expandedDoneIds.has(entry.id)}
            onToggleAction={() => onToggleDoneAction(entry.id)}
            accent={accent}
          />
        ))}
      </ul>
    </div>
  );
}

function ReadingDashboardListItem({
  entry,
  onOpen,
  onToggleFavorite,
  onStatusChange,
  onSaveNotes,
  onSetHistoryRetention,
  statusSaving,
  notesSaving,
  historyRetentionSaving,
}: {
  entry: Entry;
  onOpen: () => void;
  onToggleFavorite: () => void;
  onStatusChange: (entry: Entry, status: ReadingStatus) => void;
  onSaveNotes: (entry: Entry, notes: string) => Promise<void>;
  onSetHistoryRetention: (entry: Entry, choice: HistoryRetentionChoice) => void;
  statusSaving: boolean;
  notesSaving: boolean;
  historyRetentionSaving: boolean;
}) {
  const url = getStringMetadata(entry, "reading_url");
  const status = getReadingStatus(entry);
  const daysSinceReading = getDaysSinceReading(entry);
  const isFavorite = getBooleanMetadata(entry, "favorite");
  const selectedBook = getReadingBooks(entry).find((book) =>
    book.id === getStringMetadata(entry, "reading_selected_book_id")
  );
  const [notesOpen, setNotesOpen] = useState(false);
  const [notesDraft, setNotesDraft] = useState(entry.notes ?? "");

  const openNotes = () => {
    setNotesDraft(entry.notes ?? "");
    setNotesOpen(true);
  };

  const saveNotes = async () => {
    try {
      await onSaveNotes(entry, notesDraft);
      setNotesOpen(false);
    } catch {
      // Keep the pop-up open so the user can retry.
    }
  };

  return (
    <li className="relative border-b border-[#ffb5b2]/35 py-2 last:border-b-0 dark:border-[#ffb5b2]/35">
      <div className="flex items-start justify-between gap-3">
        <button type="button" className="min-w-0 text-left" onClick={onOpen}>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h4 className="line-clamp-1 text-sm font-semibold text-stone-950 dark:text-stone-50">{entry.title}</h4>
          </div>
          {selectedBook ? (
            <p className="mt-1 text-xs text-stone-600 dark:text-stone-300">
              Reading now: <span className="font-medium">{selectedBook.title}</span>
            </p>
          ) : null}
        </button>
        {url ? (
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[#ffb5b2]/65 text-rose-700 transition hover:border-[#ffb5b2] hover:bg-[#ffb5b2]/10 hover:text-rose-900 dark:border-[#ffb5b2]/65 dark:text-rose-100 dark:hover:border-[#ffb5b2] dark:hover:bg-[#ffb5b2]/10 dark:hover:text-white"
            aria-label={`Open ${entry.title}`}
            onClick={(event) => event.stopPropagation()}
          >
            <ExternalLink className="h-4 w-4" />
          </a>
        ) : null}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {daysSinceReading !== null ? (
            <span
              className="inline-flex h-7 items-center rounded-full bg-sky-50 px-2 text-[11px] font-medium text-sky-800 dark:bg-sky-300/10 dark:text-sky-100"
              title={`${daysSinceReading} ${daysSinceReading === 1 ? "day" : "days"} since reading`}
            >
              {daysSinceReading} {daysSinceReading === 1 ? "day" : "days"}
            </span>
          ) : null}
          <span className={`inline-flex h-7 items-center rounded-full px-2 text-[11px] font-medium ${getReadingStatusChipClass(status)}`}>
            {status === "reading" ? "Reading" : status === "done" ? "Done" : "To read"}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className={`grid h-8 w-8 place-items-center rounded-lg border transition ${isFavorite ? "border-amber-300 bg-amber-50 text-amber-600 dark:border-amber-300/50 dark:bg-amber-300/10 dark:text-amber-200" : "border-stone-300 text-stone-500 hover:border-amber-300 hover:text-amber-600 dark:border-white/20 dark:text-stone-400 dark:hover:border-amber-300/50 dark:hover:text-amber-200"}`}
            onClick={onToggleFavorite}
            aria-label={isFavorite ? `Remove ${entry.title} from favorites` : `Add ${entry.title} to favorites`}
            title={isFavorite ? "Remove from favorites" : "Add to favorites"}
          >
            <Star className={`h-4 w-4 ${isFavorite ? "fill-current" : ""}`} />
          </button>
          <button
            type="button"
            className="grid h-8 w-8 place-items-center rounded-lg border border-stone-300 text-stone-600 transition hover:border-stone-400 hover:bg-stone-100 hover:text-stone-950 dark:border-white/20 dark:text-stone-300 dark:hover:border-white/35 dark:hover:bg-white/[0.08] dark:hover:text-white"
            onClick={openNotes}
            aria-label={`${entry.notes ? "Edit" : "Add"} notes for ${entry.title}`}
            title={entry.notes ? "Edit notes" : "Add notes"}
          >
            <MessageSquarePlus className="h-4 w-4" />
          </button>
          {status !== "done" ? (
            <select
              className="h-8 cursor-pointer rounded-lg border border-stone-300 bg-white px-2 py-0 text-xs text-stone-700 outline-none transition hover:border-stone-400 focus:border-stone-500 focus:ring-2 focus:ring-stone-200 disabled:cursor-wait disabled:opacity-70 dark:border-white/20 dark:bg-stone-900 dark:text-stone-100 dark:hover:border-white/35 dark:focus:border-stone-300 dark:focus:ring-white/10"
              value=""
              disabled={statusSaving}
              onChange={(event) => {
                if (event.target.value) onStatusChange(entry, event.target.value as ReadingStatus);
              }}
              aria-label={`Update reading status for ${entry.title}`}
            >
              <option value="" disabled>Update status</option>
              <option value="to_read">To read</option>
              <option value="reading">Reading</option>
              <option value="done">Done</option>
            </select>
          ) : null}
          <HistoryRetentionControl entry={entry} saving={historyRetentionSaving} onSave={onSetHistoryRetention} />
        </div>
      </div>
      {notesOpen ? (
        <div className="absolute right-0 top-full z-20 mt-1 w-72 rounded-xl border border-stone-200 bg-white p-2 shadow-xl dark:border-white/15 dark:bg-stone-950">
          <textarea
            className="min-h-24 w-full resize-y rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-700 outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-200 dark:border-white/20 dark:bg-stone-900 dark:text-stone-100 dark:focus:border-stone-300 dark:focus:ring-white/10"
            value={notesDraft}
            onChange={(event) => setNotesDraft(event.target.value)}
            placeholder="Add notes, highlights, or learnings"
            autoFocus
          />
          <div className="mt-2 flex justify-end gap-1.5">
            <button
              type="button"
              className="grid h-8 w-8 place-items-center rounded-lg border border-stone-300 text-stone-600 transition hover:bg-stone-100 disabled:opacity-50 dark:border-white/20 dark:text-stone-300 dark:hover:bg-white/[0.08]"
              onClick={() => setNotesOpen(false)}
              disabled={notesSaving}
              aria-label="Cancel notes"
              title="Cancel notes editing"
            >
              <X className="h-4 w-4" />
            </button>
            <button
              type="button"
              className="grid h-8 w-8 place-items-center rounded-lg bg-stone-950 text-white transition hover:bg-stone-800 disabled:opacity-50 dark:bg-stone-100 dark:text-stone-950 dark:hover:bg-white"
              onClick={() => void saveNotes()}
              disabled={notesSaving}
              aria-label="Save notes"
              title="Save reading notes"
            >
              <SaveIcon className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

function ReadingDashboardRows({ entries, onOpen, onToggleFavorite, onStatusChange, onSaveNotes, onSetHistoryRetention, favoriteSavingIds, statusSavingIds, notesSavingIds, historyRetentionSavingIds }: { entries: Entry[]; onOpen: (entry: Entry) => void; onToggleFavorite: (entry: Entry) => void; onStatusChange: (entry: Entry, status: ReadingStatus) => void; onSaveNotes: (entry: Entry, notes: string) => Promise<void>; onSetHistoryRetention: (entry: Entry, choice: HistoryRetentionChoice) => void; favoriteSavingIds: Set<string>; statusSavingIds: Set<string>; notesSavingIds: Set<string>; historyRetentionSavingIds: Set<string> }) {
  const visibleEntries = entries;

  return (
    <div className="p-4">
      {visibleEntries.length === 0 ? (
        <p className="py-2 text-sm text-stone-500 dark:text-stone-400">No reading items.</p>
      ) : (
        <ul className="rounded-xl border border-[#ff8080]/50 bg-white/70 px-4 py-2 shadow-sm dark:border-[#ffb5b2]/35 dark:bg-rose-950/10">
          {visibleEntries.map((entry) => (
            <ReadingDashboardListItem
              key={entry.id}
              entry={entry}
              onOpen={() => onOpen(entry)}
              onToggleFavorite={() => onToggleFavorite(entry)}
              onStatusChange={onStatusChange}
              onSaveNotes={onSaveNotes}
              onSetHistoryRetention={onSetHistoryRetention}
              statusSaving={statusSavingIds.has(entry.id) || favoriteSavingIds.has(entry.id)}
              notesSaving={notesSavingIds.has(entry.id)}
              historyRetentionSaving={historyRetentionSavingIds.has(entry.id)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

type EntrySectionProps = {
  group: EntryGroup;
  collapsed: boolean;
  planSessionsByEntryId: Map<string, PlanSession[]>;
  latestSubscriptionLogDates: Record<string, string>;
  weeklyItemCountsByEntryId: Map<string, WeeklyItemCounts>;
  onToggle: () => void;
  onOpen: (entry: Entry) => void;
  onToggleFavorite: (entry: Entry) => void;
  onMarkDone: (entry: Entry) => void;
  doneDates: Record<string, string>;
  donePrices: Record<string, string>;
  onDoneDateChange: (entryId: string, date: string) => void;
  onDonePriceChange: (entryId: string, price: string) => void;
  onSetPlanSessionStatus: (session: PlanSession, status: PlanSessionStatus, effortLevel?: PlanEffortLevel) => void;
  onSetTaskStatus: (entry: Entry, status: TaskStatus) => void;
  onSetReadingStatus: (entry: Entry, status: ReadingStatus) => void;
  onSaveReadingNotes: (entry: Entry, notes: string) => Promise<void>;
  onSetHistoryRetention: (entry: Entry, choice: HistoryRetentionChoice) => void;
  favoriteSavingIds: Set<string>;
  entryDoneSavingIds: Set<string>;
  planSessionSavingIds: Set<string>;
  taskStatusSavingIds: Set<string>;
  readingStatusSavingIds: Set<string>;
  readingNotesSavingIds: Set<string>;
  historyRetentionSavingIds: Set<string>;
  expandedDoneIds: Set<string>;
  onToggleDoneAction: (entryId: string) => void;
};

function EntrySection({
  group,
  collapsed,
  planSessionsByEntryId,
  latestSubscriptionLogDates,
  weeklyItemCountsByEntryId,
  onToggle,
  onOpen,
  onToggleFavorite,
  onMarkDone,
  doneDates,
  donePrices,
  onDoneDateChange,
  onDonePriceChange,
  onSetPlanSessionStatus,
  onSetTaskStatus,
  onSetReadingStatus,
  onSaveReadingNotes,
  onSetHistoryRetention,
  favoriteSavingIds,
  entryDoneSavingIds,
  planSessionSavingIds,
  taskStatusSavingIds,
  readingStatusSavingIds,
  readingNotesSavingIds,
  historyRetentionSavingIds,
  expandedDoneIds,
  onToggleDoneAction,
}: EntrySectionProps) {
  if (group.entries.length === 0) return null;
  const isReadingSection = group.title === "Reading list";
  const isPurpleDarkSection = group.title === "Upcoming" || group.title === "Unscheduled";
  const toneName = getSectionTone(group.title);
  const tone = sectionToneClasses[toneName];
  const purpleDarkShell = isPurpleDarkSection ? "dark:!border-purple-400/30 dark:!bg-purple-950/15" : "";
  const purpleDarkHeader = isPurpleDarkSection
    ? "dark:!border-purple-400/25 dark:!bg-purple-400/10 dark:hover:!bg-purple-400/15"
    : "";
  const purpleDarkCount = isPurpleDarkSection
    ? "dark:!border-purple-300/25 dark:!bg-purple-300/10 dark:!text-purple-100"
    : "";
  const purpleDarkChevron = isPurpleDarkSection ? "dark:!text-purple-200" : "";

  return (
    <section className={`${isReadingSection ? "overflow-visible" : "overflow-hidden"} rounded-2xl border border-stone-200 bg-white shadow-sm ${tone.shell} ${purpleDarkShell}`}>
      <button
        type="button"
        className={`flex w-full items-center justify-between gap-4 border-b border-stone-200 bg-stone-50 px-4 py-2.5 text-left transition ${tone.header} ${purpleDarkHeader}`}
        onClick={onToggle}
        aria-expanded={!collapsed}
      >
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold tracking-tight text-stone-950 dark:text-stone-50">{group.title}</h3>
          {isReadingSection ? null : (
            <span className={`rounded-full border border-stone-200 px-2.5 py-0.5 text-xs font-semibold text-stone-600 ${tone.count} ${purpleDarkCount}`}>
              {group.entries.length}
            </span>
          )}
        </div>
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-stone-400 transition ${tone.chevron} ${purpleDarkChevron} ${collapsed ? "" : "rotate-180"}`} />
      </button>
      {collapsed ? null : isReadingSection ? (
        <ReadingDashboardRows entries={group.entries} onOpen={onOpen} onToggleFavorite={onToggleFavorite} onStatusChange={onSetReadingStatus} onSaveNotes={onSaveReadingNotes} onSetHistoryRetention={onSetHistoryRetention} favoriteSavingIds={favoriteSavingIds} statusSavingIds={readingStatusSavingIds} notesSavingIds={readingNotesSavingIds} historyRetentionSavingIds={historyRetentionSavingIds} />
      ) : (
        <CompactDashboardList
          entries={group.entries}
          planSessionsByEntryId={planSessionsByEntryId}
          latestSubscriptionLogDates={latestSubscriptionLogDates}
          weeklyItemCountsByEntryId={weeklyItemCountsByEntryId}
          onOpen={onOpen}
          onToggleFavorite={onToggleFavorite}
          onMarkDone={onMarkDone}
          doneDates={doneDates}
          donePrices={donePrices}
          onDoneDateChange={onDoneDateChange}
          onDonePriceChange={onDonePriceChange}
          onSetPlanSessionStatus={onSetPlanSessionStatus}
          onSetTaskStatus={onSetTaskStatus}
          onSetHistoryRetention={onSetHistoryRetention}
          favoriteSavingIds={favoriteSavingIds}
          entryDoneSavingIds={entryDoneSavingIds}
          planSessionSavingIds={planSessionSavingIds}
          taskStatusSavingIds={taskStatusSavingIds}
          historyRetentionSavingIds={historyRetentionSavingIds}
          expandedDoneIds={expandedDoneIds}
          onToggleDoneAction={onToggleDoneAction}
          accent={toneName}
        />
      )}
    </section>
  );
}

export default function Dashboard({ searchQuery = "" }: DashboardProps) {
  const navigate = useNavigate();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [historyRecords, setHistoryRecords] = useState<HistoryItem[]>([]);
  const [historyMonths, setHistoryMonths] = useState<number | null>(null);
  const [planSessions, setPlanSessions] = useState<PlanSession[]>([]);
  const [latestSubscriptionLogDates, setLatestSubscriptionLogDates] = useState<Record<string, string>>({});
  const [areas, setAreas] = useState<EntryOption[]>([]);
  const [categories, setCategories] = useState<EntryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [areaFilter, setAreaFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sortOption, setSortOption] = useState<SortOption>("overdue");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersPopoverRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [optionError, setOptionError] = useState<string | null>(null);
  const [adding, setAdding] = useState<ManagedKind | null>(null);
  const [favoriteSavingIds, setFavoriteSavingIds] = useState<Set<string>>(() => new Set());
  const [entryDoneSavingIds, setEntryDoneSavingIds] = useState<Set<string>>(() => new Set());
  const [doneDates, setDoneDates] = useState<Record<string, string>>({});
  const [donePrices, setDonePrices] = useState<Record<string, string>>({});
  const [planSessionSavingIds, setPlanSessionSavingIds] = useState<Set<string>>(() => new Set());
  const [taskStatusSavingIds, setTaskStatusSavingIds] = useState<Set<string>>(() => new Set());
  const [readingStatusSavingIds, setReadingStatusSavingIds] = useState<Set<string>>(() => new Set());
  const [readingNotesSavingIds, setReadingNotesSavingIds] = useState<Set<string>>(() => new Set());
  const [historyRetentionSavingIds, setHistoryRetentionSavingIds] = useState<Set<string>>(() => new Set());
  const [expandedDoneIds, setExpandedDoneIds] = useState<Set<string>>(() => new Set());
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(
    () => new Set(["Upcoming", "Unscheduled", "Completed tasks"])
  );
  const [reviewDate, setReviewDate] = useState(() => new Date());
  const currentWeekWindow = useMemo(() => getCurrentWeekWindow(reviewDate), [reviewDate]);

  const donePriceValues = useMemo(() => {
    const historyByEntryId = new Map<string, HistoryItem[]>();
    historyRecords.forEach((record) => {
      const records = historyByEntryId.get(record.entry_id);
      if (records) records.push(record);
      else historyByEntryId.set(record.entry_id, [record]);
    });
    const values: Record<string, string> = {};
    entries.filter(isSubscriptionEntry).forEach((entry) => {
      const price = getLatestLoggedPrice(historyByEntryId.get(entry.id) ?? []) ?? entry.price;
      if (price !== null) values[entry.id] = String(price);
    });
    return { ...values, ...donePrices };
  }, [donePrices, entries, historyRecords]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const entryData = await getAllEntries();
      const entryIds = entryData.map((entry) => entry.id);
      const [planSessionData, areaData, categoryData, entryHistory, retentionMonths] = await Promise.all([
        getAllPlanSessions(),
        getAreas(),
        getCategories(),
        getHistoryForEntries(entryIds),
        getHistoryMonths(),
      ]);
      setEntries(entryData);
      setHistoryRecords(entryHistory);
      setHistoryMonths(retentionMonths);
      setPlanSessions(planSessionData);
      const latestLogDates = getLatestLogDatesByEntryId(entryHistory);
      setLatestSubscriptionLogDates(latestLogDates);
      setAreas(areaData);
      setCategories(categoryData);
    } catch (loadError) {
      console.error(loadError);
      setError("Unable to load dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (!filtersOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !filtersPopoverRef.current?.contains(event.target)) {
        setFiltersOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFiltersOpen(false);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [filtersOpen]);

  useEffect(() => {
    const nextMidnight = new Date(reviewDate);
    nextMidnight.setHours(24, 0, 0, 0);
    const timeoutId = window.setTimeout(() => {
      setReviewDate(new Date());
      void loadDashboard();
    }, Math.max(0, nextMidnight.getTime() - Date.now()));

    return () => window.clearTimeout(timeoutId);
  }, [loadDashboard, reviewDate]);

  const refreshData = async () => {
    const entryData = await getAllEntries();
    const entryIds = entryData.map((entry) => entry.id);
    const [planSessionData, areaData, categoryData, entryHistory] = await Promise.all([
      getAllPlanSessions(),
      getAreas(),
      getCategories(),
      getHistoryForEntries(entryIds),
    ]);
    setEntries(entryData);
    setHistoryRecords(entryHistory);
    setPlanSessions(planSessionData);
    const latestLogDates = getLatestLogDatesByEntryId(entryHistory);
    setLatestSubscriptionLogDates(latestLogDates);
    setAreas(areaData);
    setCategories(categoryData);
  };

  const handleAddOption = async (kind: ManagedKind, name: string) => {
    setOptionError(null);
    try {
      if (kind === "area") {
        await insertArea(name);
      } else {
        await insertCategory(name);
      }
      setAdding(null);
      await refreshData();
    } catch (saveError) {
      console.error(saveError);
      setOptionError(saveError instanceof Error ? saveError.message : "Unable to add this item.");
    }
  };

  const handleRenameOption = async (kind: ManagedKind, option: EntryOption, nextName: string) => {
    setOptionError(null);
    try {
      if (kind === "area") {
        await renameArea(option, nextName);
        if (areaFilter === option.name) setAreaFilter(nextName.trim());
      } else {
        await renameCategory(option, nextName);
        if (categoryFilter === option.name) setCategoryFilter(nextName.trim());
      }
      await refreshData();
    } catch (saveError) {
      console.error(saveError);
      setOptionError(saveError instanceof Error ? saveError.message : "Unable to rename this item.");
      throw saveError;
    }
  };

  const handleToggleFavorite = async (entry: Entry) => {
    if (favoriteSavingIds.has(entry.id)) return;

    setError(null);
    setFavoriteSavingIds((current) => new Set(current).add(entry.id));
    const nextFavorite = !getBooleanMetadata(entry, "favorite");
    const nextMetadata = { ...entry.metadata, favorite: nextFavorite };

    try {
      await updateEntry(entry.id, { metadata: nextMetadata });
      setEntries((current) =>
        current.map((item) =>
          item.id === entry.id
            ? { ...item, metadata: nextMetadata, updated_at: new Date().toISOString() }
            : item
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

  const handleSetPlanSessionStatus = async (session: PlanSession, status: PlanSessionStatus, effortLevel?: PlanEffortLevel) => {
    if (planSessionSavingIds.has(session.id)) return;
    if ((status === "completed" || status === "missed") && !isPlanSessionActionable(session)) return;

    setError(null);
    setPlanSessionSavingIds((current) => new Set(current).add(session.id));
    try {
      await updatePlanSessionStatus(session.id, status, effortLevel);
      await refreshData();
    } catch (saveError) {
      console.error(saveError);
      setError("Unable to update this goal session.");
    } finally {
      setPlanSessionSavingIds((current) => {
        const next = new Set(current);
        next.delete(session.id);
        return next;
      });
    }
  };

  const handleSetTaskStatus = async (entry: Entry, status: TaskStatus) => {
    if (taskStatusSavingIds.has(entry.id)) return;

    setError(null);
    setTaskStatusSavingIds((current) => new Set(current).add(entry.id));
    try {
      await updateTaskStatus(entry, status);
      await refreshData();
    } catch (saveError) {
      console.error(saveError);
      setError(status === "completed" ? "Unable to complete this task." : "Unable to reopen this task.");
    } finally {
      setTaskStatusSavingIds((current) => {
        const next = new Set(current);
        next.delete(entry.id);
        return next;
      });
    }
  };

  const handleSetReadingStatus = async (entry: Entry, status: ReadingStatus) => {
    if (readingStatusSavingIds.has(entry.id) || status === getReadingStatus(entry)) return;

    setError(null);
    setReadingStatusSavingIds((current) => new Set(current).add(entry.id));
    const now = new Date().toISOString();
    try {
      await updateEntry(entry.id, {
        metadata: {
          ...entry.metadata,
          reading_status: status,
          reading_started_date:
            status === "reading" ? getStringMetadata(entry, "reading_started_date") || now : null,
          reading_completed_date:
            status === "done" ? getStringMetadata(entry, "reading_completed_date") || now : null,
        },
      });
      await refreshData();
    } catch (saveError) {
      console.error(saveError);
      setError("Unable to update this reading status.");
    } finally {
      setReadingStatusSavingIds((current) => {
        const next = new Set(current);
        next.delete(entry.id);
        return next;
      });
    }
  };

  const handleSaveReadingNotes = async (entry: Entry, notes: string) => {
    if (readingNotesSavingIds.has(entry.id)) return;

    setError(null);
    setReadingNotesSavingIds((current) => new Set(current).add(entry.id));
    try {
      await updateEntry(entry.id, { notes: notes.trim() || null });
      await refreshData();
    } catch (saveError) {
      console.error(saveError);
      setError("Unable to update these reading notes.");
      throw saveError;
    } finally {
      setReadingNotesSavingIds((current) => {
        const next = new Set(current);
        next.delete(entry.id);
        return next;
      });
    }
  };

  const handleSetHistoryRetention = async (entry: Entry, choice: HistoryRetentionChoice) => {
    if (historyRetentionSavingIds.has(entry.id)) return;

    setError(null);
    setHistoryRetentionSavingIds((current) => new Set(current).add(entry.id));
    const metadata = {
      ...entry.metadata,
      history_retention_choice: choice,
      keep_history_forever: choice === "forever",
    };
    try {
      await updateEntry(entry.id, { metadata });
      setEntries((current) =>
        current.map((item) => item.id === entry.id ? { ...item, metadata, updated_at: new Date().toISOString() } : item)
      );
    } catch (saveError) {
      console.error(saveError);
      setError("Unable to update history retention.");
    } finally {
      setHistoryRetentionSavingIds((current) => {
        const next = new Set(current);
        next.delete(entry.id);
        return next;
      });
    }
  };


  const handleDoneDateChange = (entryId: string, date: string) => {
    setDoneDates((current) => ({ ...current, [entryId]: date }));
  };

  const handleDonePriceChange = (entryId: string, price: string) => {
    setDonePrices((current) => ({ ...current, [entryId]: price }));
  };

  const toggleDoneAction = (entryId: string) => {
    setExpandedDoneIds((current) => {
      const next = new Set(current);
      if (next.has(entryId)) {
        next.delete(entryId);
      } else {
        next.add(entryId);
      }
      return next;
    });
  };

  const handleMarkEntryDone = async (entry: Entry) => {
    if (entryDoneSavingIds.has(entry.id)) return;
    const doneDate = doneDates[entry.id] ?? getDateInputValue();
    if (!doneDate) return;
    const isSubscription = entry.category.toLocaleLowerCase() === "subscription";
    const rawPrice = donePriceValues[entry.id] ?? "";
    const parsedPrice = rawPrice.trim() ? Number(rawPrice) : null;
    if (isSubscription && (parsedPrice === null || !Number.isFinite(parsedPrice) || parsedPrice < 0)) {
      setError("Enter a valid subscription price.");
      return;
    }

    setError(null);
    setEntryDoneSavingIds((current) => new Set(current).add(entry.id));
    try {
      await logEntryAgain(
        entry,
        new Date(doneDate),
        isSubscription
          ? {
              price: parsedPrice,
              currency: typeof entry.metadata.currency === "string" ? entry.metadata.currency : null,
            }
          : {}
      );
      setDoneDates((current) => {
        const next = { ...current };
        delete next[entry.id];
        return next;
      });
      setDonePrices((current) => {
        const next = { ...current };
        delete next[entry.id];
        return next;
      });
      setExpandedDoneIds((current) => {
        const next = new Set(current);
        next.delete(entry.id);
        return next;
      });
      await refreshData();
    } catch (saveError) {
      console.error(saveError);
      setError("Unable to mark this entry done.");
    } finally {
      setEntryDoneSavingIds((current) => {
        const next = new Set(current);
        next.delete(entry.id);
        return next;
      });
    }
  };

  const toggleSection = (title: string) => {
    setCollapsedSections((current) => {
      const next = new Set(current);
      if (next.has(title)) {
        next.delete(title);
      } else {
        next.add(title);
      }
      return next;
    });
  };

  const planSessionsByEntryId = useMemo(() => {
    const grouped = new Map<string, PlanSession[]>();
    planSessions.forEach((session) => {
      const group = grouped.get(session.entry_id) ?? [];
      group.push(session);
      grouped.set(session.entry_id, group);
    });
    return grouped;
  }, [planSessions]);

  const weeklyActivities = useMemo<WeeklyActivity[]>(() => {
    const entriesById = new Map(entries.map((entry) => [entry.id, entry]));
    const historyCountByEntryId = new Map<string, number>();
    const activities: WeeklyActivity[] = [];
    const addedEntryDates = new Set<string>();
    const localDateKey = (value: string) => {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return "";
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    };

    historyRecords.forEach((record) => {
      historyCountByEntryId.set(record.entry_id, (historyCountByEntryId.get(record.entry_id) ?? 0) + 1);
      const entry = entriesById.get(record.entry_id);
      if (!entry || !isDateWithinCurrentWeek(record.logged_date, currentWeekWindow)) return;

      const dateKey = localDateKey(record.logged_date);
      addedEntryDates.add(`${record.entry_id}:${dateKey}`);
      activities.push({
        entryId: entry.id,
        date: record.logged_date,
        status: "done",
      });
    });

    entries.forEach((entry) => {
      if (isPlanEntry(entry)) return;
      const completedCount = entry.metadata.completed_count;
      const historyCount = historyCountByEntryId.get(entry.id) ?? 0;
      const entryDateKey = localDateKey(entry.entry_date);
      if (
        typeof completedCount !== "number" ||
        completedCount <= historyCount ||
        !isDateWithinCurrentWeek(entry.entry_date, currentWeekWindow) ||
        addedEntryDates.has(`${entry.id}:${entryDateKey}`)
      ) {
        return;
      }

      addedEntryDates.add(`${entry.id}:${entryDateKey}`);
      activities.push({
        entryId: entry.id,
        date: entry.entry_date,
        status: "done",
      });
    });

    planSessions.forEach((session) => {
      if (session.status === "scheduled") {
        if (!isDateWithinCurrentWeek(session.session_date, currentWeekWindow)) return;
        const entry = entriesById.get(session.entry_id);
        if (
          !entry ||
          entry.metadata.plan_status === "paused" ||
          entry.metadata.plan_status === "completed"
        ) return;

        activities.push({
          entryId: session.entry_id,
          date: session.session_date,
          status: "due",
        });
        return;
      }

      if (session.status !== "completed" && session.status !== "missed") return;

      const date = session.status === "completed" ? session.completed_at ?? session.session_date : session.session_date;
      if (!isDateWithinCurrentWeek(date, currentWeekWindow)) return;
      const entry = entriesById.get(session.entry_id);
      if (!entry) return;

      activities.push({
        entryId: session.entry_id,
        date,
        status: session.status === "completed" ? "done" : "missed",
      });
    });

    entries.forEach((entry) => {
      if (isPlanEntry(entry) || isEntryPaused(entry.metadata) || !entry.next_due_date) return;
      if (!isDateWithinCurrentWeek(entry.next_due_date, currentWeekWindow)) return;
      const dueDateKey = localDateKey(entry.next_due_date);
      if (addedEntryDates.has(`${entry.id}:${dueDateKey}`)) return;

      activities.push({
        entryId: entry.id,
        date: entry.next_due_date,
        status: "due",
      });
    });

    return activities.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [entries, historyRecords, planSessions, currentWeekWindow]);

  const weeklyItemCountsByEntryId = useMemo(
    () => getWeeklyItemCounts(weeklyActivities, currentWeekWindow, reviewDate),
    [weeklyActivities, currentWeekWindow, reviewDate]
  );
  const activeFilterCount = (areaFilter === "all" ? 0 : 1) + (categoryFilter === "all" ? 0 : 1);

  const filteredEntries = useMemo(() => {
    const normalizedSearch = searchQuery.trim().toLocaleLowerCase();
    const visibleEntries = entries;
    const byArea = areaFilter === "all" ? visibleEntries : visibleEntries.filter((entry) => entry.area === areaFilter);
    const byCategory = categoryFilter === "all" ? byArea : byArea.filter((entry) => entry.category === categoryFilter);
    const base = normalizedSearch
      ? byCategory.filter((entry) => getEntrySearchText(entry).includes(normalizedSearch))
      : byCategory;
    if (sortOption === "area") {
      return [...base].sort((a, b) => a.area.localeCompare(b.area));
    }
    if (sortOption === "overdue") {
      return [...base].sort((a, b) => {
        const aPlanSession = getNextScheduledPlanSession(planSessionsByEntryId.get(a.id) ?? []);
        const bPlanSession = getNextScheduledPlanSession(planSessionsByEntryId.get(b.id) ?? []);
        const aDueDate = isPlanEntry(a) ? aPlanSession?.session_date ?? null : a.next_due_date;
        const bDueDate = isPlanEntry(b) ? bPlanSession?.session_date ?? null : b.next_due_date;
        const aSummary = computeTimeSummary(a.entry_date, aDueDate);
        const bSummary = computeTimeSummary(b.entry_date, bDueDate);
        const aDue = aSummary.nextDueIn ?? Number.POSITIVE_INFINITY;
        const bDue = bSummary.nextDueIn ?? Number.POSITIVE_INFINITY;
        return aDue - bDue;
      });
    }
    return [...base].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [entries, areaFilter, categoryFilter, sortOption, searchQuery, planSessionsByEntryId]);

  const retentionWarnings = useMemo(
    () => getHistoryRetentionWarnings(
      historyRecords,
      new Set(entries.filter((entry) => entry.metadata.keep_history_forever === true).map((entry) => entry.id)),
      historyMonths,
      reviewDate
    ),
    [entries, historyMonths, historyRecords, reviewDate]
  );
  const retentionWarningGroups = useMemo(() => {
    const entriesById = new Map(entries.map((entry) => [entry.id, entry]));
    return groupRetentionWarningsByEntry(retentionWarnings).flatMap((group) => {
      const entry = entriesById.get(group.entryId);
      if (!entry) return [];
      return [{
        entry,
        upcoming: group.warnings.filter((warning) => warning.daysUntilDeletion >= 0),
        overdueCount: group.warnings.filter((warning) => warning.daysUntilDeletion < 0).length,
      }];
    });
  }, [entries, retentionWarnings]);
  const overdueRetentionCount = retentionWarnings.filter((warning) => warning.daysUntilDeletion < 0).length;
  const upcomingRetentionCount = retentionWarnings.length - overdueRetentionCount;

  const entryGroups = useMemo<EntryGroup[]>(() => {
    const favorites: Entry[] = [];
    const paused: Entry[] = [];
    const overdue: Entry[] = [];
    const today: Entry[] = [];
    const dueSoon: Entry[] = [];
    const upcoming: Entry[] = [];
    const readingList: Entry[] = [];
    const unscheduled: Entry[] = [];
    const completedTasks: Entry[] = [];

    filteredEntries.forEach((entry) => {
      if (isTaskEntry(entry) && getTaskStatus(entry.metadata, latestSubscriptionLogDates[entry.id]) === "completed") {
        completedTasks.push(entry);
        return;
      }
      const planSession = getNextScheduledPlanSession(planSessionsByEntryId.get(entry.id) ?? []);
      if (isPlanEntry(entry) && entry.metadata.plan_status === "paused") {
        paused.push(entry);
        return;
      }
      if (isPlanEntry(entry) && entry.metadata.plan_status === "completed") {
        unscheduled.push(entry);
        return;
      }
      const dueDate = isPlanEntry(entry) ? planSession?.session_date ?? null : entry.next_due_date;
      const summary = computeTimeSummary(entry.entry_date, dueDate);
      if (isReadingEntry(entry)) {
        readingList.push(entry);
        return;
      }
      if (isEntryPaused(entry.metadata)) {
        paused.push(entry);
        return;
      }
      if (dueDate && summary.nextDueIn === 0) {
        today.push(entry);
        return;
      }
      if (getBooleanMetadata(entry, "favorite")) {
        favorites.push(entry);
        return;
      }
      if (dueDate && summary.isOverdue) {
        overdue.push(entry);
      } else if (dueDate && (summary.nextDueIn ?? 0) <= 7) {
        dueSoon.push(entry);
      } else if (dueDate) {
        upcoming.push(entry);
      } else {
        unscheduled.push(entry);
      }
    });

    return [
      {
        title: "Needs attention",
        description: "Items due today first, followed by favorites and overdue.",
        entries: [
          ...sortDashboardGroup(today, planSessionsByEntryId, sortOption),
          ...sortDashboardGroup(favorites, planSessionsByEntryId, sortOption),
          ...sortDashboardGroup(overdue, planSessionsByEntryId, sortOption),
        ],
      },
      {
        title: "Reading list",
        description: "Links and topics waiting for focused reading.",
        entries: selectDashboardReadingEntries(readingList),
      },
      {
        title: "Due soon",
        description: "Coming up in the next 7 days.",
        entries: sortDashboardGroup(dueSoon, planSessionsByEntryId, sortOption),
      },
      {
        title: "Paused",
        description: "Recurring routines and subscriptions paused until you resume them.",
        entries: sortDashboardGroup(paused, planSessionsByEntryId, sortOption),
      },
      {
        title: "Upcoming",
        description: "Scheduled for later.",
        entries: sortDashboardGroup(upcoming, planSessionsByEntryId, sortOption),
      },
      {
        title: "Unscheduled",
        description: "Tracked memories without a next due date.",
        entries: sortUnscheduledDashboardEntries(unscheduled, latestSubscriptionLogDates),
      },
      {
        title: "Completed tasks",
        description: "Tasks you have completed. Reopen one to return it to your active list.",
        entries: [...completedTasks].sort((a, b) => {
          const aCompletedAt = Date.parse(getTaskCompletedAt(a.metadata, latestSubscriptionLogDates[a.id]) ?? "");
          const bCompletedAt = Date.parse(getTaskCompletedAt(b.metadata, latestSubscriptionLogDates[b.id]) ?? "");
          const aSortDate = Number.isFinite(aCompletedAt) ? aCompletedAt : Number.NEGATIVE_INFINITY;
          const bSortDate = Number.isFinite(bCompletedAt) ? bCompletedAt : Number.NEGATIVE_INFINITY;
          return bSortDate - aSortDate;
        }),
      },
    ];
  }, [filteredEntries, latestSubscriptionLogDates, planSessionsByEntryId, sortOption]);

  const renderEntrySection = (group: EntryGroup) => (
    <EntrySection
      key={group.title}
      group={group}
      collapsed={collapsedSections.has(group.title)}
      planSessionsByEntryId={planSessionsByEntryId}
      latestSubscriptionLogDates={latestSubscriptionLogDates}
      weeklyItemCountsByEntryId={weeklyItemCountsByEntryId}
      onToggle={() => toggleSection(group.title)}
      onOpen={(entry) =>
        navigate(isPlanEntry(entry) ? `/goals?focus=${encodeURIComponent(entry.id)}` : isReadingEntry(entry) ? `/reading?focus=${entry.id}` : `/entry/${entry.id}`)
      }
      onToggleFavorite={handleToggleFavorite}
      onMarkDone={handleMarkEntryDone}
      doneDates={doneDates}
      donePrices={donePriceValues}
      onDoneDateChange={handleDoneDateChange}
      onDonePriceChange={handleDonePriceChange}
      onSetPlanSessionStatus={handleSetPlanSessionStatus}
      onSetTaskStatus={handleSetTaskStatus}
      onSetReadingStatus={handleSetReadingStatus}
      onSaveReadingNotes={handleSaveReadingNotes}
      onSetHistoryRetention={handleSetHistoryRetention}
      favoriteSavingIds={favoriteSavingIds}
      entryDoneSavingIds={entryDoneSavingIds}
      planSessionSavingIds={planSessionSavingIds}
      taskStatusSavingIds={taskStatusSavingIds}
      readingStatusSavingIds={readingStatusSavingIds}
      readingNotesSavingIds={readingNotesSavingIds}
      historyRetentionSavingIds={historyRetentionSavingIds}
      expandedDoneIds={expandedDoneIds}
      onToggleDoneAction={toggleDoneAction}
    />
  );
  const topRowGroups = entryGroups.slice(0, 2).filter((group) => group.entries.length > 0);
  const remainingGroups = entryGroups.slice(2).filter((group) => group.entries.length > 0);
  const topRowLayout =
    topRowGroups.length === 2
      ? "grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]"
      : "grid grid-cols-1 gap-6";

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-3 shadow-sm dark:border-white/10 dark:bg-white/[0.04]">
        <div className="relative" ref={filtersPopoverRef}>
          <button
            type="button"
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 text-sm font-medium text-stone-700 outline-none transition hover:border-stone-300 focus-visible:ring-2 focus-visible:ring-stone-400 dark:border-white/10 dark:bg-stone-950 dark:text-stone-200 dark:hover:border-white/20"
            aria-expanded={filtersOpen}
            aria-controls="dashboard-filter-panel"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            Filters
            {activeFilterCount > 0 ? (
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-stone-900 px-1 text-[11px] font-semibold text-white dark:bg-stone-100 dark:text-stone-950">
                {activeFilterCount}
              </span>
            ) : null}
            <ChevronDown className={`h-4 w-4 text-stone-500 transition ${filtersOpen ? "rotate-180" : ""}`} />
          </button>
          <div
            id="dashboard-filter-panel"
            hidden={!filtersOpen}
            className="absolute left-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-stone-200 bg-white p-4 shadow-xl dark:border-white/10 dark:bg-stone-900"
          >
            <div className="space-y-4">
              <ManagedOptionDropdown
                label="Areas"
                allLabel="All areas"
                value={areaFilter}
                options={areas}
                adding={adding === "area"}
                onSelect={setAreaFilter}
                onStartAdding={() => setAdding("area")}
                onCancelAdding={() => setAdding(null)}
                onAdd={(name) => handleAddOption("area", name)}
                onRename={(option, nextName) => handleRenameOption("area", option, nextName)}
              />
              <ManagedOptionDropdown
                label="Categories"
                allLabel="All categories"
                value={categoryFilter}
                options={categories}
                adding={adding === "category"}
                onSelect={setCategoryFilter}
                onStartAdding={() => setAdding("category")}
                onCancelAdding={() => setAdding(null)}
                onAdd={(name) => handleAddOption("category", name)}
                onRename={(option, nextName) => handleRenameOption("category", option, nextName)}
              />
              {activeFilterCount > 0 ? (
                <button
                  type="button"
                  className="text-xs font-medium text-stone-500 underline-offset-2 hover:text-stone-900 hover:underline dark:text-stone-400 dark:hover:text-white"
                  onClick={() => {
                    setAreaFilter("all");
                    setCategoryFilter("all");
                  }}
                >
                  Clear filters
                </button>
              ) : null}
              {optionError ? <p className="text-sm text-rose-600">{optionError}</p> : null}
            </div>
          </div>
        </div>
        <label className="flex min-w-0 flex-1 items-center justify-end gap-2 sm:flex-none">
          <span className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500 dark:text-stone-400">Sort</span>
          <select
            id="dashboard-sort"
            value={sortOption}
            onChange={(event) => setSortOption(event.target.value as SortOption)}
            className="h-9 min-w-0 flex-1 rounded-lg border border-stone-200 bg-white px-3 text-sm text-stone-800 outline-none transition hover:border-stone-300 dark:border-white/10 dark:bg-stone-950 dark:text-stone-100 dark:hover:border-white/20 sm:w-44 sm:flex-none"
          >
            <option value="created">Newest first</option>
            <option value="overdue">Most overdue</option>
            <option value="area">Area</option>
          </select>
        </label>
      </div>

      <div className="min-w-0">
        {retentionWarnings.length > 0 ? (
          <section className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-4 shadow-sm dark:border-amber-400/30 dark:bg-amber-950/20">
            <h2 className="text-sm font-semibold text-amber-900 dark:text-amber-200">History deletion approaching</h2>
            {upcomingRetentionCount > 0 ? (
              <p className="mt-1 text-sm text-amber-800 dark:text-amber-300">
                {upcomingRetentionCount === 1
                  ? "1 logged history record will be deleted within the next 3 days unless its entry keeps history forever."
                  : `${upcomingRetentionCount} logged history records will be deleted within the next 3 days unless their entries keep history forever.`}
              </p>
            ) : null}
            {overdueRetentionCount > 0 ? (
              <p className="mt-1 text-sm text-amber-800 dark:text-amber-300">
                {overdueRetentionCount === 1
                  ? "1 logged history record is past retention and will be deleted at the next cleanup unless its entry keeps history forever."
                  : `${overdueRetentionCount} logged history records are past retention and will be deleted at the next cleanup unless their entries keep history forever.`}
              </p>
            ) : null}
            <ul className="mt-3 max-h-60 divide-y divide-amber-300/60 overflow-y-auto dark:divide-amber-400/20">
              {retentionWarningGroups.map(({ entry, upcoming, overdueCount }) => (
                <li key={entry.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2">
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/entry/${entry.id}`}
                      className="break-words text-sm font-medium text-amber-900 underline-offset-2 hover:underline dark:text-amber-100"
                    >
                      {entry.title}
                    </Link>
                    <ul className="mt-0.5 text-xs text-amber-800 dark:text-amber-300">
                      {overdueCount > 0 ? (
                        <li>
                          {overdueCount} {overdueCount === 1 ? "record" : "records"} · {formatDeletionCountdown(-1)}
                        </li>
                      ) : null}
                      {upcoming.map((warning) => (
                        <li key={warning.id}>
                          Logged {formatCompletedDate(warning.loggedDate)} · {formatDeletionCountdown(warning.daysUntilDeletion)}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={historyRetentionSavingIds.has(entry.id)}
                    onClick={() => void handleSetHistoryRetention(entry, "forever")}
                    aria-label={`Keep history forever for ${entry.title}`}
                  >
                    Keep forever
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {error ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200">
            {error}
          </div>
        ) : loading ? (
          <div className="rounded-2xl border border-dashed border-stone-200 bg-white p-10 text-center text-sm text-stone-500 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-400">
            Loading entries...
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-200 bg-white p-10 text-center dark:border-white/10 dark:bg-white/[0.04]">
            <h3 className="text-lg font-semibold text-stone-950 dark:text-stone-50">
              {searchQuery.trim() ? "No entries match your search" : "No entries yet"}
            </h3>
            <p className="mt-2 text-sm text-stone-500 dark:text-stone-400">
              {searchQuery.trim()
                ? "Try a different title, area, category, note, tag, or form field value."
                : `Add the first memory you want ${APP_NAME} to keep for you.`}
            </p>
            {searchQuery.trim() ? null : (
              <Link className="mt-4 inline-flex h-10 items-center rounded-lg bg-stone-950 px-4 text-sm font-medium text-white transition hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-950 dark:hover:bg-white" to={getAddEntryPath(areaFilter, categoryFilter)}>
                Add your first entry
              </Link>
            )}
          </div>
        ) : (
          <div className="space-y-10">
            <div className={topRowLayout}>{topRowGroups.map(renderEntrySection)}</div>
            {remainingGroups.length > 0 ? (
              <div className="grid items-start gap-6 lg:grid-cols-2">
                {remainingGroups.map(renderEntrySection)}
              </div>
            ) : null}
          </div>
        )}
      </div>

    </section>
  );
}
