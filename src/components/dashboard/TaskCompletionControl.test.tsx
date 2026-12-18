// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import TaskCompletionControl from "./TaskCompletionControl";

afterEach(() => cleanup());

describe("TaskCompletionControl", () => {
  it("shows completion details and calls the toggle action when reopened", async () => {
    const onToggle = vi.fn();
    const user = userEvent.setup();
    render(
      <TaskCompletionControl
        completed
        completedAt="Dec 18, 2026"
        saving={false}
        onToggle={onToggle}
      />
    );

    expect(screen.getByText(/Completed/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reopen" }));
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it("disables the action while a task status update is saving", () => {
    render(
      <TaskCompletionControl
        completed={false}
        completedAt={null}
        saving
        onToggle={vi.fn()}
      />
    );

    expect(screen.getByRole("button", { name: "Complete" })).toBeDisabled();
  });
});
