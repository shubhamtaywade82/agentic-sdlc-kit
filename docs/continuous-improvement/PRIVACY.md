# Kit feedback and your privacy

The kit can help improve itself from the problems you run into. This page explains exactly what it records, what it can send, and how you stay in control. The design is in [ADR-0028](../adr/ADR-0028-continuous-repository-improvement.md).

## Off unless you turn it on

Nothing is recorded until you add this to `.ai-kit/improvement.yml` in your repository:

```yaml
version: 1
kitFeedback:
  capture: true
```

While it is off, the kit writes nothing about its own failures.

## What is recorded

When a kit command fails, the kit may save one small record in `.ai-kit/state/kit-feedback/`. That directory ignores itself in git: the kit writes its ignore file before any record, and saves no record if it can't. A plain `git add` won't pick the records up, however the kit was installed. Only these fields can exist:

| Field                            | Example                               |
| -------------------------------- | ------------------------------------- |
| Kit version                      | `0.10.2`                              |
| Command                          | `verify`                              |
| Failure class and exit code      | `runtime-error`, `2`                  |
| Generic Node error code          | `ENOENT`                              |
| Scrubbed error text              | `ENOENT: no such file, open <string>` |
| OS family and Node major version | `linux`, `22`                         |
| How often it happened here       | `3`                                   |

Any other field is rejected by the schema.

## What is never recorded or sent

- Your name, email address or GitHub username
- Your organisation, repository name or remote URL
- File paths, source code, commit hashes or branch names
- Your issues, pull requests, configuration, logs or environment variables
- Anything you typed as a command argument

Error text is scrubbed before it is saved. Your project's path and name, your home directory, your user and machine names, your git remote, branch and author details, and everything you typed are removed first. Then URLs, emails, quoted text, paths, file names, numbers and code-like names are replaced with placeholders. The result is checked again for personal data and secrets, and if anything is found, the text is dropped.

Scrubbing can't recognise an ordinary word that happens to be private to you, such as a project codename written in plain lowercase. That's why you always see the exact text before anything is sent.

## Sending a report

Nothing is ever sent automatically.

```bash
kit improve scan --target kit                      # list what has been recorded
kit improve issues --target kit                    # preview each report as the issue it would become
kit improve issues --target kit --key <key> --submit         # see exactly what would be sent, and where
kit improve issues --target kit --key <key> --submit --yes   # send it
```

Sending uses your own `gh` login, so the issue on `github.com/shubhamtaywade82/agentic-sdlc-kit` shows your GitHub account. If you don't want that, don't run `--yes`. Without `gh`, you get a prefilled link to submit in your browser, or not at all.

If the same problem has already been reported, you get a link to that issue instead of filing a duplicate. The report key is computed only from the kit version, command, failure class, error code and scrubbed error text. All of these appear in the report itself, so the key reveals nothing the report doesn't already show. Everyone who hits the same bug gets the same key.

## Your repository's own findings

`kit improve scan --target project` looks at your repository. Its findings stay with you. `kit improve issues --target project --sync` can file them as issues in your own repository, with rule, file and line only, never the matched value. They are never sent to the kit's maintainers.

## Limits

Reports you send are filed under your GitHub account, so they can be linked to that account, and to each other. A rare failure can also stand out on its own. If that matters to you, don't send it.

A scanner is a detection control. It does not make anything legally compliant on its own. If your organisation has specific obligations, review a preview before sending, or leave capture off.
