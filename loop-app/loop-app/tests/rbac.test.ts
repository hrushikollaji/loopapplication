import { describe, it, expect } from "vitest";
import { hasMinimumRole } from "@/lib/roles";

describe("hasMinimumRole", () => {
  it("allows an Admin to satisfy any minimum", () => {
    expect(hasMinimumRole("ADMIN", "ADMIN")).toBe(true);
    expect(hasMinimumRole("ADMIN", "ANALYST")).toBe(true);
    expect(hasMinimumRole("ADMIN", "VIEWER")).toBe(true);
  });

  it("allows an Analyst to satisfy Analyst/Viewer but not Admin", () => {
    expect(hasMinimumRole("ANALYST", "VIEWER")).toBe(true);
    expect(hasMinimumRole("ANALYST", "ANALYST")).toBe(true);
    expect(hasMinimumRole("ANALYST", "ADMIN")).toBe(false);
  });

  it("only allows a Viewer to satisfy Viewer", () => {
    expect(hasMinimumRole("VIEWER", "VIEWER")).toBe(true);
    expect(hasMinimumRole("VIEWER", "ANALYST")).toBe(false);
    expect(hasMinimumRole("VIEWER", "ADMIN")).toBe(false);
  });
});
