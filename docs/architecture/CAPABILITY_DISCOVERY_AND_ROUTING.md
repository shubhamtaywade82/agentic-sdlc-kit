# Capability Discovery and Routing (ADR-0053 §6)

## Overview

The capability discovery system answers: "What can this environment do right now?"
Given a work request, it selects the relevant skills, tools, agents, code
intelligence providers, and verification runners — without the developer
naming any of them.

## Capability descriptor

Every capability declares a `CapabilityDescriptor` (zod schema) with:

- `id`: fully qualified (e.g., `agentic-rails-pack/rails-performance`)
- `version`: semantic version
- `kind`: skill, command, tool, workflow, agent, code-intelligence, mcp-server
- `intent`: work kinds and task types it supports
- `stack`: technology compatibility and requirements
- `io`: input/output contract
- `permissions`: filesystem, process, network scope
- `trust`: reviewed, trusted, or unreviewed
- `evidence`: what it can prove and its limitations
- `available`: whether it's currently operational
- `fallback`: alternative when unavailable
- `provenance`: origin repository and commit SHA

## Discovery sources

1. **Skill packs**: `skill-manifest.yml` v3 with stack triggers, work kinds, yields_to
2. **Kit commands**: built-in commands (verify, doctor, context, etc.)
3. **Ecosystem components**: code-intelligence providers, CI agents, npm-release-kit
4. **Mods**: Claude Code mods with capability manifests

## Routing algorithm

1. **Intent match** (3 pts): capability's workKinds includes the primary work kind
2. **Secondary match** (1 pt per secondary kind): capability supports secondary work kinds
3. **Stack match** (2 pts per stack): capability's stacks overlap with repository stacks
4. **Availability** (1 pt): capability is currently operational

Capabilities are scored, sorted descending, capped at `maxCapabilities` (default 10).
Unavailable capabilities are flagged in the resolution but not silently dropped.

## Graceful degradation

Missing optional capabilities produce limitations in the `CapabilityResolution`,
not hard failures. The environment selects the best available alternatives
and reports what it could not use.

## Trust levels

- `reviewed`: code-reviewed, safe to use automatically
- `trusted`: fully trusted, may perform consequential operations
- `unreviewed`: discovered but not reviewed; requires explicit approval

## Fallback

When a capability is unavailable, the resolver checks for a `fallback` ID.
If the fallback is also unavailable, the limitation is recorded and the
environment proceeds with reduced capability.
