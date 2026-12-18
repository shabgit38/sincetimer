import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Pencil, Plus, Save as SaveIcon, Star, Trash2, X } from "lucide-react";
import { useSearchParams } from "react-router-dom";

import { Button } from "@/components/ui/button";
import ReadingTypeField from "@/components/reading/ReadingTypeField";
import { deleteEntry, getAllEntries, insertEntries, insertEntry, updateEntry } from "@/lib/db";
import { getReadingBooks, parseBookTitlesFromNotes, type ReadingBook } from "@/lib/readingBooks";
import {
  createReadingBookEntryPayloads,
  getArchivedReadingGroups,
  getReadingType,
  getReadingTypeLabel,
  getVisibleReadingEntries,
  isArchivedReadingGroup,
  type ReadingType,
} from "@/lib/readingItems";
import { compareReadingEntries } from "@/lib/readingSort";
import type { Entry, EntryPayload } from "@/types/entry";

type ReadingStatus = "to_read" | "reading" | "done";

type ReadingEditDraft = {
  title: string;
  type: ReadingType;
  url: string;
  topic: string;
  status: ReadingStatus;
  entryDate: string;
  completedDate: string;
  notes: string;
  priority: string;
  favorite: boolean;
};

const inputClass =
  "h-10 rounded-lg border border-stone-300 bg-white px-3 text-sm text-stone-700 focus:border-stone-500 focus:outline-none focus:ring-2 focus:ring-stone-200 dark:border-white/20 dark:bg-stone-900 dark:text-stone-100 dark:focus:border-stone-300 dark:focus:ring-white/10";
const textareaClass =
  "rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-700 focus:border-stone-500 focus:outline-none focus:ring-2 focus:ring-stone-200 dark:border-white/20 dark:bg-stone-900 dark:text-stone-100 dark:focus:border-stone-300 dark:focus:ring-white/10";

function normalizeCategory(value: string) {
  return value.trim().toLocaleLowerCase().replace(/[_-]+/g, " ");
}

function getStringMetadata(entry: Entry, key: string) {
  return typeof entry.metadata[key] === "string" ? entry.metadata[key] as string : "";
}

function getNumberMetadata(entry: Entry, key: string) {
  return typeof entry.metadata[key] === "number" ? entry.metadata[key] as number : null;
}

function withoutCompletedCount(metadata: Record<string, unknown>) {
  const nextMetadata = { ...metadata };
  delete nextMetadata.completed_count;
  return nextMetadata;
}

function getReadingStatus(entry: Entry): ReadingStatus {
  const status = getStringMetadata(entry, "reading_status");
  if (status === "reading" || status === "done") return status;
  return "to_read";
}

function getDateInputValue(date: Date | string = new Date()) {
  const localDate = typeof date === "string" ? new Date(date) : new Date(date);
  if (Number.isNaN(localDate.getTime())) return "";
  localDate.setMinutes(localDate.getMinutes() - localDate.getTimezoneOffset());
  return localDate.toISOString().slice(0, 10);
}

function getIsoFromDateInput(value: string) {
  return value ? new Date(`${value}T00:00:00`).toISOString() : null;
}

function getDaysSince(dateValue: string) {
  const logged = new Date(dateValue);
  if (Number.isNaN(logged.getTime())) return null;
  const today = new Date();
  const start = new Date(logged.getFullYear(), logged.getMonth(), logged.getDate());
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.max(0, Math.floor((end.getTime() - start.getTime()) / 86_400_000));
}

function getReadingStartedDate(entry: Entry) {
  return getStringMetadata(entry, "reading_started_date");
}

function getCompletedDate(entry: Entry) {
  return getStringMetadata(entry, "reading_completed_date");
}

function getReadingDraft(entry: Entry): ReadingEditDraft {
  const priority = getNumberMetadata(entry, "reading_priority");
  return {
    title: entry.title,
    type: getReadingType(entry.metadata, getReadingBooks(entry).length > 0 ? "book" : "other"),
    url: getStringMetadata(entry, "reading_url"),
    topic: getStringMetadata(entry, "reading_topic"),
    status: getReadingStatus(entry),
    entryDate: getDateInputValue(entry.entry_date),
    completedDate: getCompletedDate(entry) ? getDateInputValue(getCompletedDate(entry)) : "",
    notes: entry.notes ?? "",
    priority: priority ? String(priority) : "",
    favorite: entry.metadata.favorite === true,
  };
}

function statusChipClass(status: ReadingStatus) {
  if (status === "done") {
    return "border border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-300/70 dark:bg-emerald-300 dark:text-emerald-950";
  }
  if (status === "reading") {
    return "border border-sky-300 bg-sky-100 text-sky-900 dark:border-sky-300/70 dark:bg-sky-300 dark:text-sky-950";
  }
  return "border border-stone-300 bg-stone-100 text-stone-800 dark:border-white/20 dark:bg-white/[0.12] dark:text-stone-100";
}

function ReadingBookList({
  entry,
  books,
  selectedBookId,
  saving,
  onSelect,
  onAdd,
  onRemove,
  onSplit,
}: {
  entry: Entry;
  books: ReadingBook[];
  selectedBookId: string;
  saving: boolean;
  onSelect: (entry: Entry, bookId: string) => void;
  onAdd: (entry: Entry, title: string) => void;
  onRemove: (entry: Entry, bookId: string) => void;
  onSplit: (entry: Entry) => void;
}) {
  const [newBookTitle, setNewBookTitle] = useState("");

  const addBook = (event: React.FormEvent) => {
    event.preventDefault();
    const title = newBookTitle.trim();
    if (!title) return;
    onAdd(entry, title);
    setNewBookTitle("");
  };

  return (
    <div className="mt-3 rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-white/10 dark:bg-white/[0.03]">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-stone-700 dark:text-stone-200">Books in this list</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 text-[11px]"
          disabled={saving}
          onClick={() => onSplit(entry)}
        >
          Split into individual entries
        </Button>
      </div>
      <ul className="space-y-1">
        {books.map((book) => (
          <li key={book.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-white dark:hover:bg-white/[0.05]">
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
              <input
                type="radio"
                name={`reading-books-${entry.id}`}
                checked={book.id === selectedBookId}
                disabled={saving || book.status === "done"}
                onChange={() => onSelect(entry, book.id)}
                aria-label={`Read ${book.title}`}
              />
              <span className={`min-w-0 flex-1 break-words text-sm ${book.status === "done" ? "text-stone-500 line-through dark:text-stone-400" : "text-stone-800 dark:text-stone-100"}`}>
                {book.title}
              </span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${statusChipClass(book.status)}`}>
                {book.status === "reading" ? "Reading now" : book.status === "done" ? "Done" : "To read"}
              </span>
            </label>
            <button
              type="button"
              className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-stone-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-400/10 dark:hover:text-red-200"
              disabled={saving}
              onClick={() => onRemove(entry, book.id)}
              aria-label={`Remove ${book.title}`}
              title={`Remove ${book.title}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
      </ul>
      <form className="mt-2 flex gap-2" onSubmit={addBook}>
        <input
          className={`${inputClass} h-8 min-w-0 flex-1`}
          value={newBookTitle}
          onChange={(event) => setNewBookTitle(event.target.value)}
          placeholder="Add a book"
          aria-label="New book title"
        />
        <Button type="submit" size="sm" className="h-8 w-8 !px-0" disabled={saving || !newBookTitle.trim()} title="Add book" aria-label="Add book">
          <Plus className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}

type BookConversionDraft = { id: string; title: string };

function BookConversionDialog({
  drafts,
  onChange,
  onClose,
  onConvert,
  saving,
}: {
  drafts: BookConversionDraft[];
  onChange: (drafts: BookConversionDraft[]) => void;
  onClose: () => void;
  onConvert: () => void;
  saving: boolean;
}) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, saving]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="book-conversion-title"
        className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 shadow-xl dark:border-white/15 dark:bg-stone-950"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 id="book-conversion-title" className="text-lg font-semibold text-stone-950 dark:text-stone-50">Convert notes to book list</h3>
            <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">Review the detected titles. Your original notes will be preserved.</p>
          </div>
          <Button size="sm" variant="ghost" className="w-8 !px-0" onClick={onClose} disabled={saving} aria-label="Close preview">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <ul className="mt-4 space-y-2">
          {drafts.map((draft) => (
            <li key={draft.id} className="flex items-center gap-2">
              <input
                className={`${inputClass} min-w-0 flex-1`}
                value={draft.title}
                disabled={saving}
                onChange={(event) => onChange(drafts.map((item) => item.id === draft.id ? { ...item, title: event.target.value } : item))}
                aria-label="Book title preview"
              />
              <Button
                size="sm"
                variant="outline"
                className="w-8 !px-0"
                disabled={saving}
                onClick={() => onChange(drafts.filter((item) => item.id !== draft.id))}
                aria-label={`Remove ${draft.title || "book"} from preview`}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <Button
            size="sm"
            variant="outline"
            disabled={saving}
            onClick={() => onChange([...drafts, { id: crypto.randomUUID(), title: "" }])}
          >
            <Plus className="mr-1 h-4 w-4" /> Add book
          </Button>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button size="sm" onClick={onConvert} disabled={saving || !drafts.some((draft) => draft.title.trim())}>
              {saving ? "Converting..." : "Convert"}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}

function ReadingListItem({
  entry,
  onStatusChange,
  onToggleFavorite,
  onStartEdit,
  onDelete,
  onSelectBook,
  onAddBook,
  onRemoveBook,
  onSplitBookList,
  onConvertNotes,
  statusSaving,
  focused,
  itemRef,
}: {
  entry: Entry;
  onStatusChange: (entry: Entry, status: ReadingStatus) => void;
  onToggleFavorite: (entry: Entry) => void;
  onStartEdit: (entry: Entry) => void;
  onDelete: (entry: Entry) => void;
  onSelectBook: (entry: Entry, bookId: string) => void;
  onAddBook: (entry: Entry, title: string) => void;
  onRemoveBook: (entry: Entry, bookId: string) => void;
  onSplitBookList: (entry: Entry) => void;
  onConvertNotes: (entry: Entry) => void;
  statusSaving: boolean;
  focused: boolean;
  itemRef: (node: HTMLDivElement | null) => void;
}) {
  const url = getStringMetadata(entry, "reading_url");
  const topic = getStringMetadata(entry, "reading_topic") || "General";
  const status = getReadingStatus(entry);
  const priority = getNumberMetadata(entry, "reading_priority");
  const readingStartedDate = getReadingStartedDate(entry);
  const elapsedDays = status === "reading" && readingStartedDate
    ? getDaysSince(readingStartedDate)
    : status === "to_read"
      ? getDaysSince(entry.entry_date)
      : null;
  const completedDate = getCompletedDate(entry);
  const isFavorite = entry.metadata.favorite === true;
  const books = getReadingBooks(entry);
  const selectedBookId = getStringMetadata(entry, "reading_selected_book_id");
  const type = books.length > 0 ? "book" : getReadingType(entry.metadata);
  const canConvertNotes = parseBookTitlesFromNotes(entry.notes ?? "").length > 0;

  return (
    <div
      ref={itemRef}
      className={`rounded-xl border-b border-stone-200 px-2 py-3 last:border-b-0 dark:border-white/10 ${
        focused ? "bg-sky-50 ring-2 ring-sky-300/70 dark:bg-sky-400/10 dark:ring-sky-300/40" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-stone-600 dark:bg-white/[0.08] dark:text-stone-300">
              {getReadingTypeLabel(type)}
            </span>
            <p className="text-[11px] uppercase tracking-[0.16em] text-stone-500 dark:text-stone-400">{topic}</p>
          </div>
          <h3 className="mt-1 break-words text-sm font-semibold text-stone-950 dark:text-stone-50">{entry.title}</h3>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition ${isFavorite ? "border-amber-300 bg-amber-50 text-amber-600 dark:border-amber-300/50 dark:bg-amber-300/10 dark:text-amber-200" : "border-stone-300 text-stone-500 hover:border-amber-300 hover:text-amber-600 dark:border-white/15 dark:text-stone-400 dark:hover:border-amber-300/50 dark:hover:text-amber-200"}`}
            onClick={() => onToggleFavorite(entry)}
            aria-label={isFavorite ? `Remove ${entry.title} from favorites` : `Add ${entry.title} to favorites`}
            title={isFavorite ? "Remove from favorites" : "Add to favorites"}
          >
            <Star className={`h-4 w-4 ${isFavorite ? "fill-current" : ""}`} />
          </button>
        {url ? (
          <a
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stone-300 text-stone-600 transition hover:border-stone-500 hover:text-stone-950 dark:border-white/15 dark:text-stone-300 dark:hover:border-white/35 dark:hover:text-stone-50"
            href={url}
            target="_blank"
            rel="noreferrer"
            aria-label={`Open ${entry.title}`}
          >
            <ExternalLink className="h-4 w-4" />
          </a>
        ) : null}
        </div>
      </div>
      <div className="mt-2 flex flex-col items-start gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="h-8 w-9 border-sky-300/70 bg-transparent px-0 text-sky-700 hover:border-sky-400 hover:bg-sky-50 dark:border-sky-300/65 dark:bg-transparent dark:text-sky-200 dark:hover:border-sky-200 dark:hover:bg-sky-400/10"
            onClick={() => onStartEdit(entry)}
            aria-label={`Edit ${entry.title}`}
            title="Edit"
          >
            <Pencil className="h-[18px] w-[18px] stroke-[2.4]" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8 w-9 border-red-300/70 bg-transparent px-0 text-red-700 hover:border-red-400 hover:bg-red-50 dark:border-red-300/65 dark:bg-transparent dark:text-red-200 dark:hover:border-red-200 dark:hover:bg-red-400/10"
            onClick={() => onDelete(entry)}
            aria-label={`Delete ${entry.title}`}
            title="Delete"
          >
            <Trash2 className="h-[18px] w-[18px]" />
          </Button>
          <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${statusChipClass(status)}`}>
            {status === "reading" ? "Reading" : status === "done" ? "Done" : "To read"}
          </span>
        </div>
        <div className="flex w-full flex-wrap items-center justify-start gap-1.5 text-[11px] sm:w-auto sm:justify-end">
          <select
              className={`${inputClass} h-8 cursor-pointer py-0 disabled:cursor-wait disabled:opacity-70`}
              value=""
              onChange={(event) => {
                if (event.target.value) onStatusChange(entry, event.target.value as ReadingStatus);
              }}
              disabled={statusSaving}
              aria-label={`Reading status for ${entry.title}`}
            >
              <option value="" disabled>Update status</option>
              <option value="to_read">To read</option>
              <option value="reading">Reading</option>
              <option value="done">Done</option>
            </select>
          {priority ? (
            <span className="rounded-full bg-stone-100 px-2.5 py-1 font-medium text-stone-600 dark:bg-white/[0.06] dark:text-stone-300">
              Priority {priority}
            </span>
          ) : null}
          {status !== "done" ? (
            <span className="rounded-full bg-stone-100 px-2.5 py-1 font-medium text-stone-600 dark:bg-white/[0.06] dark:text-stone-300">
              {elapsedDays === null
                ? "Date unknown"
                : `${elapsedDays} days since ${status === "reading" ? "reading" : "created"}`}
            </span>
          ) : null}
          {completedDate ? (
            <span className="rounded-full bg-stone-100 px-2.5 py-1 font-medium text-stone-600 dark:bg-white/[0.06] dark:text-stone-300">
              Completed {getDateInputValue(completedDate)}
            </span>
          ) : null}
        </div>
      </div>
      {books.length > 0 ? (
        <ReadingBookList
          entry={entry}
          books={books}
          selectedBookId={selectedBookId}
          saving={statusSaving}
          onSelect={onSelectBook}
          onAdd={onAddBook}
          onRemove={onRemoveBook}
          onSplit={onSplitBookList}
        />
      ) : null}
      {entry.notes && books.length > 0 ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-xs font-medium text-stone-500 dark:text-stone-400">Original notes (preserved)</summary>
          <p className="mt-1 whitespace-pre-line text-sm text-stone-600 dark:text-stone-300">{entry.notes}</p>
        </details>
      ) : entry.notes ? (
        <div className="mt-2 flex flex-wrap items-start justify-between gap-2">
          <p className="min-w-0 flex-1 whitespace-pre-line text-sm text-stone-600 dark:text-stone-300">{entry.notes}</p>
          {canConvertNotes ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 shrink-0 text-[11px]"
              onClick={() => onConvertNotes(entry)}
            >
              Convert notes to book list
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function ReadingEditForm({
  draft,
  saving,
  onChange,
  onCancel,
  onSave,
}: {
  draft: ReadingEditDraft;
  saving: boolean;
  onChange: (draft: ReadingEditDraft) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  return (
    <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 dark:border-white/10 dark:bg-white/[0.04]">
      <div className="grid gap-3 md:grid-cols-2">
        <label className="grid gap-1 text-xs font-medium text-stone-600 dark:text-stone-300">
          Title
          <input className={inputClass} value={draft.title} onChange={(event) => onChange({ ...draft, title: event.target.value })} />
        </label>
        <ReadingTypeField
          id="reading-edit-type"
          value={draft.type}
          onChange={(type) => onChange({ ...draft, type })}
          labelClassName="grid gap-1 text-xs font-medium text-stone-600 dark:text-stone-300"
          selectClassName={inputClass}
        />
        <label className="grid gap-1 text-xs font-medium text-stone-600 dark:text-stone-300">
          Link
          <input className={inputClass} value={draft.url} onChange={(event) => onChange({ ...draft, url: event.target.value })} />
        </label>
        <label className="grid gap-1 text-xs font-medium text-stone-600 dark:text-stone-300">
          Topic
          <input className={inputClass} value={draft.topic} onChange={(event) => onChange({ ...draft, topic: event.target.value })} />
        </label>
        <label className="grid gap-1 text-xs font-medium text-stone-600 dark:text-stone-300">
          Reading status
          <select className={inputClass} value={draft.status} onChange={(event) => onChange({ ...draft, status: event.target.value as ReadingStatus })}>
            <option value="to_read">To read</option>
            <option value="reading">Reading</option>
            <option value="done">Done</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium text-stone-600 dark:text-stone-300">
          Saved date
          <input
            className={inputClass}
            type="date"
            value={draft.entryDate}
            onChange={(event) => onChange({ ...draft, entryDate: event.target.value })}
          />
        </label>
        {draft.status === "done" ? (
          <label className="grid gap-1 text-xs font-medium text-stone-600 dark:text-stone-300">
            Completed date
            <input
              className={inputClass}
              type="date"
              value={draft.completedDate}
              onChange={(event) => onChange({ ...draft, completedDate: event.target.value })}
            />
          </label>
        ) : null}
        <label className="grid gap-1 text-xs font-medium text-stone-600 dark:text-stone-300">
          Priority
          <input
            className={inputClass}
            type="number"
            min="1"
            max="5"
            value={draft.priority}
            onChange={(event) => onChange({ ...draft, priority: event.target.value })}
          />
        </label>
        <label className="grid gap-1 text-xs font-medium text-stone-600 dark:text-stone-300 md:col-span-2">
          Notes / highlights / learnings
          <textarea
            className={`${textareaClass} min-h-20`}
            value={draft.notes}
            onChange={(event) => onChange({ ...draft, notes: event.target.value })}
          />
        </label>
        <label className="flex items-center gap-2 text-xs font-medium text-stone-600 dark:text-stone-300">
          <input type="checkbox" checked={draft.favorite} onChange={(event) => onChange({ ...draft, favorite: event.target.checked })} /> Favorite
        </label>
      </div>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button size="sm" className="w-8 !px-0" variant="outline" onClick={onCancel} disabled={saving} title="Cancel reading changes" aria-label="Cancel reading changes">
          <X className="h-4 w-4" />
        </Button>
        <Button size="sm" className="w-8 !px-0" onClick={onSave} disabled={saving} title="Save reading changes" aria-label="Save reading changes">
          <SaveIcon className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

export default function Reading() {
  const [searchParams] = useSearchParams();
  const focusedId = searchParams.get("focus");
  const itemRefs = useRef(new Map<string, HTMLDivElement>());
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingEntryId, setSavingEntryId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<ReadingEditDraft | null>(null);
  const [conversionEntryId, setConversionEntryId] = useState<string | null>(null);
  const [conversionDrafts, setConversionDrafts] = useState<BookConversionDraft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [readingType, setReadingType] = useState<ReadingType>("book");
  const [url, setUrl] = useState("");
  const [topic, setTopic] = useState("");
  const [notes, setNotes] = useState("");
  const [priority, setPriority] = useState("");
  const [status, setStatus] = useState<ReadingStatus>("to_read");
  const [entryDate, setEntryDate] = useState(() => getDateInputValue());
  const [completedDate, setCompletedDate] = useState("");
  const [favorite, setFavorite] = useState(false);

  const loadReading = async () => {
    setLoading(true);
    setError(null);
    try {
      setEntries((await getAllEntries()).filter((entry) => normalizeCategory(entry.category) === "reading"));
    } catch (loadError) {
      console.error(loadError);
      setError("Unable to load reading list.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReading();
  }, []);

  useEffect(() => {
    if (loading || !focusedId) return;
    itemRefs.current.get(focusedId)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [entries, focusedId, loading]);

  const visibleEntries = useMemo(() => getVisibleReadingEntries(entries), [entries]);
  const archivedGroups = useMemo(() => getArchivedReadingGroups(entries), [entries]);

  const columns = useMemo(() => {
    return {
      active: visibleEntries.filter((entry) => getReadingStatus(entry) !== "done").sort(compareReadingEntries),
      done: visibleEntries.filter((entry) => getReadingStatus(entry) === "done").sort(compareReadingEntries),
    };
  }, [visibleEntries]);

  const startNotesConversion = (entry: Entry) => {
    setConversionEntryId(entry.id);
    setConversionDrafts(
      parseBookTitlesFromNotes(entry.notes ?? "").map((bookTitle) => ({
        id: crypto.randomUUID(),
        title: bookTitle,
      }))
    );
  };

  const closeNotesConversion = () => {
    if (savingEntryId === conversionEntryId) return;
    setConversionEntryId(null);
    setConversionDrafts([]);
  };

  const handleConvertNotes = async () => {
    const entry = entries.find((item) => item.id === conversionEntryId);
    if (!entry) {
      setError("Unable to find this reading item.");
      return;
    }

    const titles = conversionDrafts.map((draft) => draft.title.trim()).filter(Boolean);
    if (titles.length === 0) {
      setError("Add at least one book title to convert.");
      return;
    }

    const status = getReadingStatus(entry);
    const now = new Date().toISOString();
    const books = titles.map((bookTitle, index) => ({
      id: conversionDrafts.filter((draft) => draft.title.trim())[index].id,
      title: bookTitle,
      status: status === "done" ? "done" as const : status === "reading" && index === 0 ? "reading" as const : "to_read" as const,
    }));

    setSavingEntryId(entry.id);
    setError(null);
    try {
      await updateEntry(entry.id, {
        metadata: {
          ...entry.metadata,
          reading_books: books,
          reading_selected_book_id: status === "reading" ? books[0]?.id ?? null : null,
          reading_started_date: status === "reading" ? getReadingStartedDate(entry) || now : null,
        },
      });
      setConversionEntryId(null);
      setConversionDrafts([]);
      await loadReading();
    } catch (convertError) {
      console.error(convertError);
      setError("Unable to convert notes to a book list.");
    } finally {
      setSavingEntryId(null);
    }
  };

  const saveBooks = async (
    entry: Entry,
    books: ReadingBook[],
    metadataUpdates: Record<string, unknown>,
    failureMessage: string
  ) => {
    setSavingEntryId(entry.id);
    setError(null);
    try {
      await updateEntry(entry.id, {
        metadata: { ...entry.metadata, reading_books: books, ...metadataUpdates },
      });
      await loadReading();
    } catch (saveError) {
      console.error(saveError);
      setError(failureMessage);
    } finally {
      setSavingEntryId(null);
    }
  };

  const handleSelectBook = (entry: Entry, bookId: string) => {
    const books = getReadingBooks(entry);
    const selectedBook = books.find((book) => book.id === bookId);
    if (!selectedBook || selectedBook.status === "done" || bookId === getStringMetadata(entry, "reading_selected_book_id")) return;
    const now = new Date().toISOString();
    const updatedBooks = books.map((book) => ({
      ...book,
      status: book.id === bookId ? "reading" as const : book.status === "reading" ? "to_read" as const : book.status,
    }));
    void saveBooks(entry, updatedBooks, {
      reading_selected_book_id: bookId,
      reading_status: "reading",
      reading_started_date: getReadingStartedDate(entry) || now,
      reading_completed_date: null,
    }, "Unable to select this book.");
  };

  const handleAddBook = (entry: Entry, title: string) => {
    const books = getReadingBooks(entry);
    void saveBooks(entry, [...books, { id: crypto.randomUUID(), title, status: "to_read" }], {
      reading_status: getReadingStatus(entry) === "done" ? "to_read" : getReadingStatus(entry),
      reading_completed_date: getReadingStatus(entry) === "done" ? null : getCompletedDate(entry) || null,
    }, "Unable to add this book.");
  };

  const handleRemoveBook = (entry: Entry, bookId: string) => {
    const books = getReadingBooks(entry);
    const removedSelectedBook = bookId === getStringMetadata(entry, "reading_selected_book_id");
    const updatedBooks = books.filter((book) => book.id !== bookId);
    void saveBooks(entry, updatedBooks, removedSelectedBook ? {
      reading_selected_book_id: null,
      reading_status: "to_read",
      reading_started_date: null,
      reading_completed_date: null,
    } : {}, "Unable to remove this book.");
  };

  const handleSplitBookList = async (entry: Entry) => {
    if (savingEntryId === entry.id || isArchivedReadingGroup(entry)) return;
    const bookCount = getReadingBooks(entry).length;
    if (bookCount === 0) return;
    if (!window.confirm(
      `Create ${bookCount} individual reading entries? The original list will be kept in the archive.`
    )) return;

    setSavingEntryId(entry.id);
    setError(null);
    try {
      const currentEntries = await getAllEntries();
      const currentGroup = currentEntries.find((item) => item.id === entry.id);
      if (!currentGroup) throw new Error("Unable to find this reading list.");
      const currentBooks = getReadingBooks(currentGroup);
      const payloads = createReadingBookEntryPayloads(currentGroup);
      if (payloads.length === 0) throw new Error("This reading list no longer contains any books.");

      const existingChildren = currentEntries.filter(
        (item) => item.metadata.reading_migration_source_group_id === currentGroup.id
      );
      const existingByIndex = new Map<number, Entry>();
      existingChildren.forEach((child) => {
        const index = child.metadata.reading_migration_source_book_index;
        if (typeof index !== "number" || !Number.isInteger(index)) return;
        if (existingByIndex.has(index)) {
          throw new Error("Duplicate split records were found. The original list was not archived.");
        }
        existingByIndex.set(index, child);
      });
      if ([...existingByIndex.keys()].some((index) => index < 0 || index >= payloads.length)) {
        throw new Error("The source list changed during a previous split. No new entries were created.");
      }

      for (const [index, payload] of payloads.entries()) {
        const existingChild = existingByIndex.get(index);
        if (!existingChild) continue;
        if (existingChild.metadata.reading_migration_source_book_id !== currentBooks[index]?.id) {
          throw new Error("The source list changed during a previous split. No new entries were created.");
        }
        await updateEntry(existingChild.id, payload);
      }

      const missingPayloads = payloads.filter((_, index) => !existingByIndex.has(index));
      await insertEntries(missingPayloads);

      await updateEntry(currentGroup.id, {
        metadata: {
          ...currentGroup.metadata,
          reading_archived: true,
          reading_archived_at: new Date().toISOString(),
          reading_split_item_count: payloads.length,
        },
      });
      await loadReading();
    } catch (splitError) {
      console.error(splitError);
      setError("Unable to split this book list. The original is preserved; retry the split to continue.");
    } finally {
      setSavingEntryId(null);
    }
  };

  const handleAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const trimmedUrl = url.trim();
    const trimmedTitle = title.trim();
    const trimmedTopic = topic.trim();
    const trimmedNotes = notes.trim();
    if (!trimmedTitle) {
      setError("Title is required.");
      return;
    }
    if (!entryDate) {
      setError("Saved date is required.");
      return;
    }

    const parsedPriority = priority.trim() ? Number(priority) : null;
    if (parsedPriority !== null && (!Number.isInteger(parsedPriority) || parsedPriority < 1 || parsedPriority > 5)) {
      setError("Priority must be a whole number between 1 and 5.");
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const payload: EntryPayload = {
        title: trimmedTitle,
        area: "personal",
        category: "reading",
        entry_date: getIsoFromDateInput(entryDate) ?? nowIso,
        next_due_date: null,
        repeat_interval_days: null,
        metadata: {
          reading_type: readingType,
          reading_url: trimmedUrl || null,
          reading_topic: trimmedTopic || null,
          reading_status: status,
          reading_priority: parsedPriority,
          reading_started_date: status === "reading" ? nowIso : null,
          reading_completed_date: status === "done" ? getIsoFromDateInput(completedDate) ?? nowIso : null,
          tags: trimmedTopic ? [trimmedTopic] : [],
          favorite,
        },
        price: null,
        notes: trimmedNotes || null,
        reminder_enabled: false,
        reminder_time: null,
      };
      await insertEntry(payload);
      setTitle("");
      setReadingType("book");
      setUrl("");
      setTopic("");
      setNotes("");
      setPriority("");
      setStatus("to_read");
      setEntryDate(getDateInputValue());
      setCompletedDate("");
      setFavorite(false);
      await loadReading();
    } catch (saveError) {
      console.error(saveError);
      setError("Unable to add this reading item.");
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (entry: Entry, nextStatus: ReadingStatus) => {
    if (savingEntryId === entry.id || nextStatus === getReadingStatus(entry)) return;
    setError(null);
    setSavingEntryId(entry.id);
    const now = new Date().toISOString();
    try {
      const books = getReadingBooks(entry);
      if (books.length > 0) {
        const selectedBookId = getStringMetadata(entry, "reading_selected_book_id");
        let updatedBooks = books;
        let readingStatus = nextStatus;
        let nextSelectedBookId: string | null = null;
        let readingStartedDate: string | null = null;
        let readingCompletedDate: string | null = null;

        if (nextStatus === "reading") {
          const nextBook = books.find((book) => book.id === selectedBookId && book.status !== "done")
            ?? books.find((book) => book.status !== "done");
          if (!nextBook) {
            setError("Add or choose an unfinished book before marking this list as reading.");
            return;
          }
          nextSelectedBookId = nextBook.id;
          readingStartedDate = getReadingStartedDate(entry) || now;
          updatedBooks = books.map((book) => ({
            ...book,
            status: book.id === nextBook.id ? "reading" as const : book.status === "reading" ? "to_read" as const : book.status,
          }));
        } else if (nextStatus === "to_read") {
          updatedBooks = books.map((book) => book.status === "reading" ? { ...book, status: "to_read" as const } : book);
        } else {
          const activeBookId = books.some((book) => book.id === selectedBookId && book.status === "reading")
            ? selectedBookId
            : null;
          updatedBooks = books.map((book) => {
            if (activeBookId) {
              return book.id === activeBookId ? { ...book, status: "done" as const } : book;
            }
            return { ...book, status: "done" as const };
          });
          const allBooksDone = updatedBooks.every((book) => book.status === "done");
          readingStatus = allBooksDone ? "done" : "to_read";
          readingCompletedDate = allBooksDone ? now : null;
        }

        await updateEntry(entry.id, {
          metadata: {
            ...withoutCompletedCount(entry.metadata),
            reading_books: updatedBooks,
            reading_selected_book_id: nextSelectedBookId,
            reading_status: readingStatus,
            reading_started_date: readingStartedDate,
            reading_completed_date: readingCompletedDate,
          },
        });
        await loadReading();
        return;
      }

      await updateEntry(entry.id, {
        metadata: {
          ...withoutCompletedCount(entry.metadata),
          reading_status: nextStatus,
          reading_started_date:
            nextStatus === "reading" ? getStringMetadata(entry, "reading_started_date") || now : null,
          reading_completed_date:
            nextStatus === "done" ? getStringMetadata(entry, "reading_completed_date") || now : null,
        },
      });
      await loadReading();
    } catch (saveError) {
      console.error(saveError);
      setError("Unable to update this reading status.");
    } finally {
      setSavingEntryId(null);
    }
  };

  const handleToggleFavorite = async (entry: Entry) => {
    if (savingEntryId === entry.id) return;
    setSavingEntryId(entry.id);
    setError(null);
    const nextMetadata = { ...entry.metadata, favorite: entry.metadata.favorite !== true };
    try {
      await updateEntry(entry.id, { metadata: nextMetadata });
      setEntries((current) => current.map((item) => item.id === entry.id ? { ...item, metadata: nextMetadata } : item));
    } catch (saveError) {
      console.error(saveError);
      setError("Unable to update favorite.");
    } finally {
      setSavingEntryId(null);
    }
  };

  const handleDelete = async (entry: Entry) => {
    if (savingEntryId === entry.id || !window.confirm(`Delete "${entry.title}"? This cannot be undone.`)) return;
    setError(null);
    setSavingEntryId(entry.id);
    try {
      await deleteEntry(entry.id);
      setEntries((current) => current.filter((item) => item.id !== entry.id));
      if (editingId === entry.id) cancelEditing();
    } catch (deleteError) {
      console.error(deleteError);
      setError("Unable to delete this reading item.");
    } finally {
      setSavingEntryId(null);
    }
  };

  const startEditing = (entry: Entry) => {
    setEditingId(entry.id);
    setEditDraft(getReadingDraft(entry));
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditDraft(null);
  };

  const handleSaveEdit = async (entry: Entry) => {
    if (!editDraft) return;
    setError(null);

    const trimmedTitle = editDraft.title.trim();
    const trimmedUrl = editDraft.url.trim();
    const trimmedTopic = editDraft.topic.trim();
    const trimmedNotes = editDraft.notes.trim();
    const parsedPriority = editDraft.priority.trim() ? Number(editDraft.priority) : null;

    if (!trimmedTitle) {
      setError("Title is required.");
      return;
    }
    if (parsedPriority !== null && (!Number.isInteger(parsedPriority) || parsedPriority < 1 || parsedPriority > 5)) {
      setError("Priority must be a whole number between 1 and 5.");
      return;
    }
    if (!editDraft.entryDate) {
      setError("Entry date is required.");
      return;
    }

    setSavingEntryId(entry.id);
    try {
      const statusChanged = editDraft.status !== getReadingStatus(entry);
      const completedDate = editDraft.status === "done" ? getIsoFromDateInput(editDraft.completedDate) ?? new Date().toISOString() : null;
      const startedDate = editDraft.status === "reading"
        ? statusChanged
          ? new Date().toISOString()
          : getReadingStartedDate(entry) || new Date().toISOString()
        : null;
      await updateEntry(entry.id, {
        title: trimmedTitle,
        entry_date: getIsoFromDateInput(editDraft.entryDate) ?? entry.entry_date,
        next_due_date: null,
        repeat_interval_days: null,
        metadata: {
          ...entry.metadata,
          reading_type: editDraft.type,
          reading_url: trimmedUrl || null,
          reading_topic: trimmedTopic || null,
          reading_status: editDraft.status,
          reading_priority: parsedPriority,
          reading_completed_date: completedDate,
          reading_started_date: startedDate,
          tags: trimmedTopic ? [trimmedTopic] : [],
          favorite: editDraft.favorite,
        },
        notes: trimmedNotes || null,
      });
      cancelEditing();
      await loadReading();
    } catch (saveError) {
      console.error(saveError);
      setError("Unable to update this reading item.");
    } finally {
      setSavingEntryId(null);
    }
  };

  const setItemRef = (entryId: string) => (node: HTMLDivElement | null) => {
    if (node) {
      itemRefs.current.set(entryId, node);
    } else {
      itemRefs.current.delete(entryId);
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-stone-950 dark:text-stone-50">Reading</h2>
          <p className="text-sm text-stone-500 dark:text-stone-400">Track each book, article, or post individually by topic and status.</p>
        </div>
      </div>

      {error ? <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div> : null}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_300px]">
      {loading ? (
        <div className="rounded-2xl border border-dashed border-[#ff8080] bg-white p-8 text-sm text-stone-500 dark:border-[#ff8080] dark:bg-white/[0.04] xl:col-span-2">Loading reading list...</div>
      ) : visibleEntries.length === 0 && archivedGroups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#ff8080] bg-white p-8 text-sm text-stone-500 dark:border-[#ff8080] dark:bg-white/[0.04] xl:col-span-2">No reading items yet.</div>
      ) : (
        <>
          <section className="space-y-4 xl:col-span-2">
            <div className="flex items-center gap-2 px-1">
              <h3 className="text-base font-semibold text-stone-950 dark:text-stone-50">Reading items</h3>
              <span className="rounded-full border border-stone-200 px-2.5 py-0.5 text-xs font-semibold text-stone-600 dark:border-white/10 dark:text-stone-300">
                {columns.active.length}
              </span>
            </div>
            {columns.active.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#ff8080] bg-white p-8 text-sm text-stone-500 dark:border-[#ff8080] dark:bg-white/[0.04]">
                No active reading items.
              </div>
            ) : (
              <ul className="grid gap-3 rounded-2xl border border-[#ff8080] bg-white p-4 shadow-sm dark:border-[#ff8080] dark:bg-white/[0.04]">
                {columns.active.map((entry) => (
                  <li key={entry.id} className="space-y-3">
                    <ReadingListItem
                      entry={entry}
                      onStatusChange={handleStatusChange}
                      onToggleFavorite={handleToggleFavorite}
                      onDelete={handleDelete}
                      onStartEdit={startEditing}
                      onSelectBook={handleSelectBook}
                      onAddBook={handleAddBook}
                      onRemoveBook={handleRemoveBook}
                      onSplitBookList={handleSplitBookList}
                      onConvertNotes={startNotesConversion}
                      statusSaving={savingEntryId === entry.id}
                      focused={focusedId === entry.id}
                      itemRef={setItemRef(entry.id)}
                    />
                    {editingId === entry.id && editDraft ? (
                      <ReadingEditForm
                        draft={editDraft}
                        saving={savingEntryId === entry.id}
                        onChange={setEditDraft}
                        onCancel={cancelEditing}
                        onSave={() => void handleSaveEdit(entry)}
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="order-3 rounded-2xl border border-emerald-300 bg-white p-4 shadow-sm dark:border-emerald-300/35 dark:bg-emerald-950/10 xl:col-span-2 xl:col-start-1 xl:row-start-2">
            <div className="mb-2 flex items-center gap-2">
              <h3 className="text-base font-semibold text-stone-950 dark:text-stone-50">Done</h3>
              <span className="rounded-full border border-stone-200 px-2.5 py-0.5 text-xs font-semibold text-stone-600 dark:border-white/10 dark:text-stone-300">{columns.done.length}</span>
            </div>
            {columns.done.length === 0 ? (
              <p className="py-4 text-sm text-stone-500 dark:text-stone-400">No completed reading items.</p>
            ) : (
              <ul className="space-y-3">
                {columns.done.map((entry) => (
                  <li key={entry.id} className="space-y-3">
                    <ReadingListItem entry={entry} onStatusChange={handleStatusChange} onToggleFavorite={handleToggleFavorite} onStartEdit={startEditing} onDelete={handleDelete} onSelectBook={handleSelectBook} onAddBook={handleAddBook} onRemoveBook={handleRemoveBook} onSplitBookList={handleSplitBookList} onConvertNotes={startNotesConversion} statusSaving={savingEntryId === entry.id} focused={focusedId === entry.id} itemRef={setItemRef(entry.id)} />
                    {editingId === entry.id && editDraft ? <ReadingEditForm draft={editDraft} saving={savingEntryId === entry.id} onChange={setEditDraft} onCancel={cancelEditing} onSave={() => void handleSaveEdit(entry)} /> : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
        <form className="order-2 grid gap-3 rounded-2xl border border-[#ff8080] bg-white p-4 shadow-sm dark:border-[#ff8080] dark:bg-white/[0.04] xl:col-start-3 xl:row-start-1" onSubmit={handleAdd}>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <span className="rounded-full bg-stone-100 px-2.5 py-1 text-stone-600 dark:bg-white/[0.08] dark:text-stone-300">Area: Personal</span>
            <span className="rounded-full bg-stone-100 px-2.5 py-1 text-stone-600 dark:bg-white/[0.08] dark:text-stone-300">Category: Reading</span>
          </div>
          <ReadingTypeField
            id="reading-new-type"
            value={readingType}
            onChange={setReadingType}
            labelClassName="grid gap-1 text-xs font-medium text-stone-600 dark:text-stone-300"
            selectClassName={inputClass}
          />
          <label className="grid gap-1 text-xs font-medium text-stone-600 dark:text-stone-300">Title *<input className={inputClass} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Book, article, or post name" required /></label>
          <label className="grid gap-1 text-xs font-medium text-stone-600 dark:text-stone-300">Link (optional)<input className={inputClass} type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://..." /></label>
          <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-3">
            <label className="grid min-w-0 gap-1 text-xs font-medium text-stone-600 dark:text-stone-300">Topic<input className={`${inputClass} h-9 min-w-0 w-full`} value={topic} onChange={(event) => setTopic(event.target.value)} /></label>
            <label className="grid min-w-0 gap-1 text-xs font-medium text-stone-600 dark:text-stone-300">Priority<input className={`${inputClass} h-9 min-w-0 w-full px-2 text-center`} type="number" value={priority} onChange={(event) => setPriority(event.target.value)} placeholder="1–5" min="1" max="5" step="1" /></label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-xs font-medium text-stone-600 dark:text-stone-300">Status<select className={`${inputClass} h-9`} value={status} onChange={(event) => setStatus(event.target.value as ReadingStatus)}><option value="to_read">To read</option><option value="reading">Reading</option><option value="done">Done</option></select></label>
            <label className="grid min-w-0 gap-1 text-xs font-medium text-stone-600 dark:text-stone-300">Saved date<input className={`${inputClass} h-9 min-w-0 w-full px-1.5 text-xs`} type="date" value={entryDate} onChange={(event) => setEntryDate(event.target.value)} required /></label>
          </div>
          {status === "done" ? <label className="grid min-w-0 gap-1 text-xs font-medium text-stone-600 dark:text-stone-300">Completed date<input className={`${inputClass} h-9 min-w-0 w-full px-1.5 text-xs`} type="date" value={completedDate} onChange={(event) => setCompletedDate(event.target.value)} /></label> : null}
          <label className="grid gap-1 text-xs font-medium text-stone-600 dark:text-stone-300">Notes / highlights / learnings<textarea className={`${textareaClass} min-h-32`} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Why this matters, highlights, or what to research next" /></label>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-xs font-medium text-stone-600 dark:text-stone-300"><input type="checkbox" checked={favorite} onChange={(event) => setFavorite(event.target.checked)} /> Favorite</label>
          </div>
          <Button className="w-10 !px-0" type="submit" disabled={saving} title="Save new reading entry" aria-label="Save new reading entry"><SaveIcon className="h-4 w-4" /></Button>
        </form>
      </div>
      {archivedGroups.length > 0 ? (
        <section className="rounded-2xl border border-stone-200 bg-white p-4 dark:border-white/10 dark:bg-white/[0.04]">
          <h3 className="text-base font-semibold text-stone-950 dark:text-stone-50">Archived original book lists</h3>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            These source lists are kept as read-only copies after splitting.
          </p>
          <ul className="mt-3 space-y-2">
            {archivedGroups.map((group) => {
              const books = getReadingBooks(group);
              return (
                <li key={group.id} className="rounded-lg border border-stone-200 px-3 py-2 dark:border-white/10">
                  <details>
                    <summary className="cursor-pointer text-sm font-medium text-stone-800 dark:text-stone-100">
                      {group.title} ({books.length} {books.length === 1 ? "book" : "books"})
                    </summary>
                    <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">
                      Topic: {getStringMetadata(group, "reading_topic") || "General"}
                    </p>
                    <ul className="mt-2 space-y-1">
                      {books.map((book) => (
                        <li key={book.id} className="flex items-center justify-between gap-2 text-sm text-stone-700 dark:text-stone-200">
                          <span>{book.title}</span>
                          <span className="text-xs capitalize">{book.status.replace("_", " ")}</span>
                        </li>
                      ))}
                    </ul>
                    {group.notes ? (
                      <p className="mt-2 whitespace-pre-line text-sm text-stone-600 dark:text-stone-300">
                        {group.notes}
                      </p>
                    ) : null}
                  </details>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      {conversionEntryId ? (
        <BookConversionDialog
          drafts={conversionDrafts}
          onChange={setConversionDrafts}
          onClose={closeNotesConversion}
          onConvert={() => void handleConvertNotes()}
          saving={savingEntryId === conversionEntryId}
        />
      ) : null}
    </section>
  );
}
