import type { Entry } from "@/types/entry";

function getStatusRank(entry: Entry) {
  if (entry.metadata.reading_status === "reading") return 0;
  if (entry.metadata.reading_status === "done") return 2;
  return 1;
}

function getPriority(entry: Entry) {
  const priority = entry.metadata.reading_priority;
  return typeof priority === "number" && Number.isFinite(priority) && priority > 0
    ? priority
    : Number.POSITIVE_INFINITY;
}

function normalizeTopic(entry: Entry) {
  const topic = entry.metadata.reading_topic;
  return typeof topic === "string" ? topic.trim().replace(/\s+/g, " ").toLocaleLowerCase() : "";
}

export function compareReadingEntries(a: Entry, b: Entry) {
  return (
    getStatusRank(a) - getStatusRank(b) ||
    getPriority(a) - getPriority(b) ||
    Number(b.metadata.favorite === true) - Number(a.metadata.favorite === true) ||
    normalizeTopic(a).localeCompare(normalizeTopic(b), undefined, { sensitivity: "base" }) ||
    a.title.localeCompare(b.title, undefined, { sensitivity: "base" })
  );
}
