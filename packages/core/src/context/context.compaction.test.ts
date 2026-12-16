import { describe, expect, it } from "vitest";
import { compactContext, compactionViolations } from "./compaction.js";

describe("context.compaction (T4.3)", () => {
  it("preserves contract/state/boundaries/evidence refs when compacting notes", () => {
    const before = {
      contract: { id: "T-1", acceptanceCriteria: ["a", "b"] },
      state: { phase: "implementing", outstandingWork: ["fix tests"] },
      boundaries: { modifiedFiles: ["src/a.ts"], approvedPaths: ["src/"] },
      evidenceRefs: ["EV-1", "EV-2"],
      notes: ["long note 1", "long note 2"],
    };
    const after = compactContext(before, 0);
    expect(after.notes).toEqual([]);
    expect(compactionViolations(before, after)).toEqual([]);
    expect(after).toEqual({ ...before, notes: [] });
  });

  it("detects invariant violations (contract/state/boundaries/evidence must never change)", () => {
    const before = {
      contract: { id: "T-1", acceptanceCriteria: ["a"] },
      state: { phase: "implementing", outstandingWork: [] },
      boundaries: { modifiedFiles: ["a.ts"], approvedPaths: ["src/"] },
      evidenceRefs: ["EV-1"],
      notes: [],
    };
    const bad = {
      ...before,
      contract: { id: "T-1", acceptanceCriteria: ["rewritten"] },
      state: { phase: "done", outstandingWork: [] },
      boundaries: { modifiedFiles: ["a.ts"], approvedPaths: ["other/"] },
      evidenceRefs: [],
    };
    const v = compactionViolations(before, bad);
    expect(v).toContain("contract.acceptanceCriteria changed");
    expect(v).toContain("state.phase changed");
    expect(v).toContain("boundaries.approvedPaths changed");
    expect(v).toContain("evidenceRefs changed");
  });
});
