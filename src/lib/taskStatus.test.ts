import { describe, expect, it } from "vitest";

import { getTaskStatus, getTaskStatusMetadata, isTaskCategory } from "./taskStatus";

describe("task status", () => {
  it("recognizes task categories without case or separator differences", () => {
    expect(isTaskCategory("Task")).toBe(true);
    expect(isTaskCategory("one-off task")).toBe(false);
    expect(isTaskCategory("routine")).toBe(false);
  });

  it("treats existing tasks without a status as active", () => {
    expect(getTaskStatus({})).toBe("active");
    expect(getTaskStatus({ task_status: "completed" })).toBe("completed");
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
