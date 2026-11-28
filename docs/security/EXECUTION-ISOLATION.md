# Execution isolation (roadmap Phase 8, issue #49)

## What exists

- `.ai-kit/execution.yml` declares a profile. It is optional. Without one, verification runs on the
  host, as it always has, and `kit doctor` says so.
- `kind: host` is host execution and never claims isolation.
- `kind: container` runs verification in a container under a digest-pinned image. Docker or Podman
  is required.
- `requireIsolation: true` makes isolation mandatory. If the runtime cannot be reached, `kit doctor`
  fails and nothing runs on the host. This is the property that matters most, and the tests check it.
- `requireIsolation: false` (advisory) may fall back to the host, and the fallback is reported.

## The argv the kit builds

Every container run gets, by construction:

- no shell: the command is the argv given, after the image;
- the workspace as the only bind mount;
- `--read-only` root filesystem and a `noexec` `/tmp`;
- `--cap-drop ALL` and `no-new-privileges`;
- no privileged mode and no host network;
- network `none` unless an explicit allowlist is configured;
- CPU, memory and timeout limits.

## What is not proven here

- **No live container has run in this environment.** The Docker client is installed, but the daemon
  is not reachable. The live test is reported as skipped with that reason. The argv and the decision
  are unit-tested without a daemon.
- **The network allowlist is not enforced by the argv.** `network: allowlist` selects a bridge
  network. Restricting it to the listed hosts needs a network policy outside this argv. That policy is
  not built. An allowlist is therefore not yet a security boundary.
- **Image supply chain.** The image must be pinned by digest. The kit does not verify the image's
  provenance or contents.
- **Containers are not a complete sandbox.** They reduce risk. They do not protect against a kernel
  exploit or a malicious image. Do not describe them as one.

## Mods (issue #10)

The agentic-mods evidence commands should use the same profile. That wiring is a follow-up on the mods
side, against this contract. It is not built.
