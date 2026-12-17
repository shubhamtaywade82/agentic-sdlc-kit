import { describe, expect, it } from "vitest";
import { WorktreeCoordinator } from "./worktrees.js";

describe("agents.worktree (T3.3)", () => {
  it("isolates concurrent writers into disjoint worktrees", () => {
    const c = new WorktreeCoordinator();
    c.allocateWriter("agent-a", "/repo/.worktrees/a");
    c.allocateWriter("agent-b", "/repo/.worktrees/b");
    expect(c.list().map((l) => l.path).sort()).toEqual(["/repo/.worktrees/a", "/repo/.worktrees/b"]);
    expect(() => c.allocateWriter("agent-c", "/repo/.worktrees/a")).toThrow(/already leased/);
  });

  it("enforces a single integration owner", () => {
    const c = new WorktreeCoordinator();
    c.allocateWriter("agent-a", "/repo/.worktrees/a");
    c.allocateWriter("agent-b", "/repo/.worktrees/b");
    c.claimIntegrationOwner("agent-a", "/repo/.worktrees/a");
    expect(c.getIntegrationOwner()).toBe("agent-a");
    expect(() => c.claimIntegrationOwner("agent-b", "/repo/.worktrees/b")).toThrow(/already assigned/);
  });
});
