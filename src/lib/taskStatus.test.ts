import { describe, expect, it } from "vitest";

import {
  getTaskCompletedAt,
  getTaskStatus,
  getTaskStatusMetadata,
  isTaskCategory,
} from "./taskStatus";

describe("task status", () => {
  it("recognizes task categories without case or separator differences", () => {
    expect(isTaskCategory("Task")).toBe(true);
    expect(isTaskCategory("one-off task")).toBe(false);
    expect(isTaskCategory("routine")).toBe(false);
  });

  it("uses the latest log for legacy task status unless a status was explicitly set", () => {
    expect(getTaskStatus({})).toBe("active");
    expect(getTaskStatus({ task_status: "completed" })).toBe("completed");
    expect(getTaskStatus({}, "2026-12-17T10:00:00.000Z")).toBe("completed");
    expect(getTaskStatus({ task_status: "active" }, "2026-12-17T10:00:00.000Z")).toBe("active");
  });

  it("uses the stored completion timestamp or falls back to the latest history date", () => {
    expect(getTaskCompletedAt({}, "2026-12-17T10:00:00.000Z")).toBe("2026-12-17T10:00:00.000Z");
    expect(
      getTaskCompletedAt(
        { task_status: "completed", task_completed_at: "2026-12-18T08:00:00.000Z" },
        "2026-12-17T10:00:00.000Z"
      )
    ).toBe("2026-12-18T08:00:00.000Z");
    expect(getTaskCompletedAt({ task_status: "active" }, "2026-12-17T10:00:00.000Z")).toBeNull();
  });

  it("preserves other metadata and clears the completion date when reopened", () => {
    const completed = getTaskStatusMetadata({ favorite: true }, "completed", "2026-12-18T08:00:00.000Z");
    expect(completed).toEqual({
      favorite: true,
      task_status: "completed",
      task_completed_at: "2026-12-18T08:00:00.000Z",
    });

    expect(getTaskStatusMetadata(completed, "active")).toEqual({
      favorite: true,
      task_status: "active",
      task_completed_at: null,
    });
  });
});
