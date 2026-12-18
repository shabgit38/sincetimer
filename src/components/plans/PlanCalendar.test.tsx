// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import PlanCalendar from "./PlanCalendar";
import type { PlanSession } from "@/types/plan";

const session: PlanSession = {
  id: "session-1",
  entry_id: "entry-1",
  user_id: "user-1",
  session_date: "2099-01-15T12:00:00.000Z",
  session_type: "learn",
  title: "Learn CSS",
  status: "scheduled",
  completed_at: null,
  score: null,
  notes: null,
  metadata: { topic: "Flexbox" },
  created_at: "2099-01-01T00:00:00.000Z",
  updated_at: "2099-01-01T00:00:00.000Z",
};

function renderCalendar(readOnly: boolean) {
  const onMarkDone = vi.fn();
  const result = render(
    <PlanCalendar
      sessions={[session]}
      planTitle="Frontend"
      topics={["Flexbox"]}
      readOnly={readOnly}
      readOnlyMessage="Resume this plan to manage sessions."
      updatingId={null}
      onMarkDone={onMarkDone}
      onMarkMissed={vi.fn()}
      onUpdateSession={vi.fn()}
      onDeleteSession={vi.fn()}
    />
  );
  return { onMarkDone, ...result };
}

afterEach(() => cleanup());

describe("PlanCalendar", () => {
  it("shows session actions and records the selected effort for an active plan", async () => {
    const user = userEvent.setup();
    const { onMarkDone } = renderCalendar(false);

    const completionAction = screen.getByRole("combobox", { name: "Complete Learn CSS with an effort level" });
    expect(completionAction).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit Learn CSS" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete Learn CSS" })).toBeInTheDocument();
    await user.selectOptions(completionAction, "mvp");
    expect(onMarkDone).toHaveBeenCalledWith(session, "mvp");
  });

  it("shows session details but hides actions for a paused plan", () => {
    renderCalendar(true);

    expect(screen.getByText("Topic: Flexbox")).toBeInTheDocument();
    expect(screen.getByText("Resume this plan to manage sessions.")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Select topic for Learn CSS" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Complete Learn CSS with an effort level" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit Learn CSS" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete Learn CSS" })).not.toBeInTheDocument();
  });
});
