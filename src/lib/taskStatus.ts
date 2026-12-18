import type { Entry } from "@/types/entry";

export type TaskStatus = "active" | "completed";

export function isTaskCategory(category: string) {
  return category.trim().toLocaleLowerCase().replace(/[_-]+/g, " ") === "task";
}

export function isTaskEntry(entry: Pick<Entry, "category">) {
  return isTaskCategory(entry.category);
}

export function getTaskStatus(metadata: Record<string, unknown>, latestHistoryDate?: string | null): TaskStatus {
  if (metadata.task_status === "completed") return "completed";
  if (metadata.task_status === "active") return "active";
  return latestHistoryDate ? "completed" : "active";
}

export function getTaskCompletedAt(metadata: Record<string, unknown>, latestHistoryDate?: string | null) {
  if (metadata.task_status === "active") return null;
  if (typeof metadata.task_completed_at === "string") return metadata.task_completed_at;
  return latestHistoryDate ?? null;
}

export function getTaskStatusMetadata(
  metadata: Record<string, unknown>,
  status: TaskStatus,
  completedAt?: string | null
) {
  return {
    ...metadata,
    task_status: status,
    task_completed_at:
      status === "completed" ? completedAt ?? new Date().toISOString() : null,
  };
}
