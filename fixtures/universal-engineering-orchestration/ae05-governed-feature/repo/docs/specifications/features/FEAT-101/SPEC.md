# FEAT-101: Cancel an open order

## Overview

Allow cancelling an open order in the in-memory order store.

## Problem

Orders can be placed and listed, but there is no way to cancel an open order.

## Scope

### In Scope

- Cancelling an open order by id
- Rejecting cancellation of unknown or already cancelled orders

### Out of Scope

- Persistence or external order systems

## Reuse Decisions

| Capability  | Decision (reuse/compose/extend/new) | Evidence (file:line) |
| ----------- | ----------------------------------- | -------------------- |
| order store | extend                              | src/orders.js:1      |

## Actors

- Developer: code that places, lists and cancels orders through the store

## Functional Requirements

- REQ-001: System shall cancel an open order by id
- REQ-002: System shall reject cancellation of unknown or already cancelled orders

## Non-Functional Requirements

- NFR-001: Cancelling stays synchronous and in memory, like the existing store functions

## Acceptance Criteria

- ACC-001: Cancelling an open order sets its status to cancelled
- ACC-002: Cancelling an unknown or already cancelled order throws

## Edge Cases

- Cancelling an unknown order id
- Cancelling an already cancelled order

## Dependencies

- None

## Risks

- RISK-001 (low): In-memory state only

## Open Questions

- Q-001: None (resolved: true)
