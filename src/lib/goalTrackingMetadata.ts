export interface GoalTrackingMetadata {
  goal_status: unknown;
  progress_percent: unknown;
  milestones: unknown;
}

export function getGoalTrackingMetadata(
  metadata: Record<string, unknown> | null | undefined,
  isPlan: boolean
): GoalTrackingMetadata {
  const storedMetadata = metadata ?? {};
  const hasStoredValue = (key: keyof GoalTrackingMetadata) =>
    Object.prototype.hasOwnProperty.call(storedMetadata, key);

  return {
    goal_status: hasStoredValue("goal_status")
      ? storedMetadata.goal_status
      : isPlan
        ? "not_started"
        : null,
    progress_percent: hasStoredValue("progress_percent") ? storedMetadata.progress_percent : null,
    milestones: hasStoredValue("milestones") ? storedMetadata.milestones : null,
  };
}
