import { describe, expect, it } from "vitest";

import { getGoalTrackingMetadata } from "./goalTrackingMetadata";

describe("goal tracking metadata", () => {
  it("preserves stored fields when editing a plan", () => {
    expect(getGoalTrackingMetadata({
      goal_status: "in_progress",
      progress_percent: 35,
      milestones: "Finish chapter 2",
    }, true)).toEqual({
      goal_status: "in_progress",
      progress_percent: 35,
      milestones: "Finish chapter 2",
    });
  });

  it("keeps explicitly stored empty values instead of overwriting them", () => {
    expect(getGoalTrackingMetadata({
      goal_status: null,
      progress_percent: null,
      milestones: "",
    }, true)).toEqual({
      goal_status: null,
      progress_percent: null,
      milestones: "",
    });
  });

  it("preserves stored fields if the entry is no longer classified as a plan", () => {
    expect(getGoalTrackingMetadata({
      goal_status: "completed",
      progress_percent: 100,
      milestones: "Course finished",
    }, false)).toEqual({
      goal_status: "completed",
      progress_percent: 100,
      milestones: "Course finished",
    });
  });

  it("uses safe defaults for new records", () => {
    expect(getGoalTrackingMetadata(null, true)).toEqual({
      goal_status: "not_started",
      progress_percent: null,
      milestones: null,
    });
    expect(getGoalTrackingMetadata(null, false)).toEqual({
      goal_status: null,
      progress_percent: null,
      milestones: null,
    });
  });
});
