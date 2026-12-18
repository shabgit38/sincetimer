import { describe, expect, it } from "vitest";

import { isPlanCategory } from "./entryClassification";

describe("isPlanCategory", () => {
  it("recognizes plan categories without relying on the Area value", () => {
    expect(isPlanCategory("Learning")).toBe(true);
    expect(isPlanCategory("Habit")).toBe(true);
    expect(isPlanCategory("Practice")).toBe(true);
    expect(isPlanCategory("Plan")).toBe(true);
    expect(isPlanCategory("Goal")).toBe(false);
  });
});
