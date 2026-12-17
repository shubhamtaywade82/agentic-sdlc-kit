export interface WorktreeLease {
  readonly agentId: string;
  readonly path: string;
  readonly role: "writer" | "integration-owner";
}

export class WorktreeCoordinator {
  private readonly leases = new Map<string, WorktreeLease>();
  private integrationOwner: string | null = null;

  allocateWriter(agentId: string, path: string): WorktreeLease {
    if (this.leases.has(agentId)) return this.leases.get(agentId)!;
    for (const lease of this.leases.values()) {
      if (lease.path === path) throw new Error(`worktree path already leased: ${path}`);
    }
    const lease: WorktreeLease = { agentId, path, role: "writer" };
    this.leases.set(agentId, lease);
    return lease;
  }

  claimIntegrationOwner(agentId: string, path: string): WorktreeLease {
    if (this.integrationOwner && this.integrationOwner !== agentId) {
      throw new Error(`integration owner already assigned: ${this.integrationOwner}`);
    }
    this.integrationOwner = agentId;
    const lease: WorktreeLease = { agentId, path, role: "integration-owner" };
    this.leases.set(agentId, lease);
    return lease;
  }

  getIntegrationOwner(): string | null {
    return this.integrationOwner;
  }

  list(): WorktreeLease[] {
    return [...this.leases.values()];
  }
}
