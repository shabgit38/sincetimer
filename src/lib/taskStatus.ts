import type { Entry } from "@/types/entry";

export type TaskStatus = "active" | "completed";

export function isTaskCategory(category: string) {
  return category.trim().toLocaleLowerCase().replace(/[_-]+/g, " ") === "task";
}

export function isTaskEntry(entry: Pick<Entry, "category">) {
  return isTaskCategory(entry.category);
}

export function getTaskStatus(metadata: Record<string, unknown>): TaskStatus {
  return metadata.task_status === "completed" ? "completed" : "active";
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
