# BUG-101: Transfer accepts negative amounts

## Overview

Reject transfers whose amount is not positive so that a defect cannot move money backwards.

## Problem

A negative amount passes the funds check and moves money from the target account back to the source account.

## Scope

### In Scope

- Rejecting a transfer whose amount is not positive
- Leaving account balances unchanged when the amount is rejected

### Out of Scope

- Changing the positive-transfer behaviour or error messages
- Persistence or external account systems

## Reuse Decisions

| Capability        | Decision (reuse/compose/extend/new) | Evidence (file:line) |
| ----------------- | ----------------------------------- | -------------------- |
| transfer function | extend                              | src/transfer.js:1    |

## Actors

- Developer: code that moves balances between accounts through the transfer function

## Functional Requirements

- REQ-001: System shall reject an amount that is not positive

## Non-Functional Requirements

- NFR-001: Validation stays synchronous and in memory, like the existing transfer checks

## Acceptance Criteria

- ACC-001: A negative amount is rejected with an error and moves no money

## Edge Cases

- Negative amount between two known accounts
- Zero amount

## Dependencies

- None

## Risks

- RISK-001 (low): In-memory state only

## Open Questions

- Q-001: None (resolved: true)
