---
name: dream
description: "Memory consolidation for this repository. Consolidates durable working memory into memory.md and docs/memory/ with a 24 hour auto-dream cycle. Use when the session start hook reports a pending dream, or when the user asks to dream or consolidate memory."
tags: [memory, consolidation, claude, maintenance, autodream]
model: sonnet
effort: high
context: fork
---

# Dream - Memory Consolidation

Dream keeps project memory clean, current, and usable.

Auto cadence:

- Session end hook runs a fast 24h check.
- If due, it creates a pending marker.
- Session start hook detects marker and runs `/dream`.

This skill is repository-local by design.

## Memory Targets

All consolidation writes must go to these locations in the current repository. `memory.md` and `docs/memory/` are **committed source** — shared, pushed, and read by agents at task start. `docs/dreams/` run reports and the last-run timestamp are committed too; only the pending marker is local.

- `memory.md` (top-level index — committed)
- `docs/memory/` (topic files — committed)
- `docs/dreams/` (run reports and last-run timestamp — committed; pending marker — local, gitignored)

State files managed by this skill:

- `docs/dreams/.dream-pending`
- `docs/dreams/.last-dream-epoch`

## Onboarding

The skill installs to `.claude/skills/dream/` in the repository. Wire the two hooks in the repository's `.claude/settings.json`:

```json
{
  "hooks": {
    "SessionStart": [
      { "hooks": [ { "type": "command", "command": "bash \"$CLAUDE_PROJECT_DIR/.claude/skills/dream/session-start.sh\" \"$CLAUDE_PROJECT_DIR\" || true" } ] }
    ],
    "SessionEnd": [
      { "hooks": [ { "type": "command", "command": "bash \"$CLAUDE_PROJECT_DIR/.claude/skills/dream/dream-hook.sh\" \"$CLAUDE_PROJECT_DIR\"" } ] }
    ]
  }
}
```

- The session end hook runs the 24h check and creates `docs/dreams/.dream-pending` when a dream is due.
- The session start hook prints `dream-start: pending marker found. run /dream now` when the marker exists. Claude Code adds that line to the session context: when you see it, run this skill before other work, unless the user's first message is urgent, in which case run it right after.
- `CLAUDE_PROJECT_DIR` is the checkout the session runs in, so the hooks also work in worktrees. `docs/dreams/.last-dream-epoch` is committed, so a new worktree inherits the last-run time of the branch it starts from.

Before starting Phase 1, check if a run report for today already exists in `docs/dreams/`. If a partial run is detected (e.g. `.dream-pending` exists but no matching run report), log a warning in the new run report and proceed from Phase 1 rather than assuming a clean state.
## 4-Phase Execution

Run phases in order.

```
ORIENT -> GATHER SIGNAL -> CONSOLIDATE -> PRUNE AND INDEX
```

## Phase 1: ORIENT

Goal: map current memory state before editing.

1. Ensure required paths exist:

```bash
mkdir -p docs/memory docs/dreams
test -f memory.md || printf "# Memory Index\n\n" > memory.md
```

For each recommended topic file in `docs/memory/` (`preferences.md`, `decisions.md`, `corrections.md`, `patterns.md`, `facts.md`), create it with a minimal header if it does not exist:

```bash
test -f docs/memory/preferences.md || printf '# Preferences\n\n' > docs/memory/preferences.md
test -f docs/memory/decisions.md || printf '# Decisions\n\n' > docs/memory/decisions.md
test -f docs/memory/corrections.md || printf '# Corrections\n\n' > docs/memory/corrections.md
test -f docs/memory/patterns.md || printf '# Patterns\n\n' > docs/memory/patterns.md
test -f docs/memory/facts.md || printf '# Facts\n\n' > docs/memory/facts.md
```

2. Read and inventory:

- `memory.md`
- all files under `docs/memory/`
- recent run reports under `docs/dreams/`

3. Note:

- duplicates
- stale relative dates
- broken references

## Phase 2: GATHER SIGNAL

Goal: collect durable facts from available session/project context.

This skill runs in a forked context on Sonnet at high effort (`context: fork` in the frontmatter), whatever model the session uses. A forked run does not see the conversation, so take signal from the repository: `git log` since the last dream, `specs/*/progress/`, decision notes and the existing memory files. If the caller passed notes as arguments, treat them as session context.

Signal sources (use what is available):

- recent chat/session context
- repository docs and decision notes
- existing memory topic files
- user corrections and explicit preferences

Extract only durable items:

- preferences
- corrections
- decisions
- recurring patterns
- stable project facts

Avoid transient or one-off noise.

## Phase 3: CONSOLIDATE

Goal: merge signal into topic memory without duplicates.

Rules grouped by concern. Apply each group systematically.

### A. Deduplication

1. No duplicate facts across topic files.
2. **Deduplicate across topic files.** Same fact in `decisions.md` + `patterns.md` + `memory.md` → keep in the most domain-specific file only. Index quick-ref bullets can summarize, but topic files must not repeat each other.

### B. Staleness

3. Replace contradicted entries with latest explicit user direction.
4. **Remove stale entries.** If an entry was true at time of writing but the codebase has since changed (e.g. "no Playwright infra" after Playwright was added), remove it. A stale fact is worse than no fact.

### C. Scope and content per file

5. **Strip operational/changelog entries from `facts.md`.** Commit hashes, file counts, task file lists, and test-run stats are changelog metadata — they belong in dream run reports, not in durable facts. Keep only hard stable codebase facts (model fields, port numbers, file locations, enum values, API contracts).
6. **Strip commit changelog entries from `decisions.md`.** "Task XX commit `hash`: N files, +X/-Y" is a changelog, not a decision. Keep the architectural/product decision and its rationale; drop the file-list changelog.
7. **Keep `corrections.md` reusable.** One-time events (phantom commit hash, single misassignment) are not reusable lessons. Keep entries that teach a generalizable lesson (always re-read file after fix, always check zombie processes before start, always verify model flags before dropping a feature).

### D. Format

2. Convert relative time to absolute dates when possible.
3. Keep entries concise and actionable.

Recommended topic files in `docs/memory/`:

- `preferences.md` — user workflow preferences
- `decisions.md` — architectural + product decisions (no commit changelogs)
- `corrections.md` — reusable lessons (no one-time events)
- `patterns.md` — reusable codebase patterns (no stale entries)
- `facts.md` — hard stable codebase facts only (no operational metadata)

Entry format:

```markdown
- [YYYY-MM-DD] Fact text. (source: session/project, confidence: high|medium)
```

### What belongs where (quick guide)

| Signal type                                   | Goes in          | Does NOT go in                         |
| --------------------------------------------- | ---------------- | -------------------------------------- |
| User preference / workflow rule               | `preferences.md` | —                                      |
| Architectural or product decision + rationale | `decisions.md`   | commit hashes, file lists              |
| Reusable lesson / methodology                 | `corrections.md` | one-time events                        |
| Codebase pattern / how-to                     | `patterns.md`    | stale facts                            |
| Hard stable fact (model, port, enum, route)   | `facts.md`       | commit hashes, test counts, file lists |

## Phase 4: PRUNE AND INDEX

Goal: keep memory index lean and trustworthy.

1. Rebuild `memory.md` as an index, not a dump.
2. Keep index concise and navigable.
3. Remove stale or broken references.
4. Keep no more than 10 bullets in Quick Reference, selecting only facts referenced across multiple topic files or flagged as critical by the user.

Expected structure for `memory.md`:

```markdown
# Memory Index

Last consolidated: YYYY-MM-DD

## Topic Files

- docs/memory/preferences.md
- docs/memory/decisions.md
- docs/memory/corrections.md
- docs/memory/patterns.md
- docs/memory/facts.md

## Quick Reference

- most important stable facts only
```

## Git: Track Reports, Ignore the Pending Marker

`memory.md`, `docs/memory/`, the run reports in `docs/dreams/` and `docs/dreams/.last-dream-epoch` are committed. Only the pending marker is local.

1. `.gitignore` (repo root) carries exactly this for dream state:

```gitignore
# Local dream state (pending marker only; reports and timestamp are tracked)
docs/dreams/.dream-pending
```

2. After a run, the new report and the updated `.last-dream-epoch` show up in `git status`. Commit them together with the memory changes of that run, under the repository's normal commit approval rules.

**Exception: repositories that keep memory out of git.** If the repo's `.gitignore` already ignores `memory.md`, `docs/memory/` or `docs/dreams/` (for example a public repository), that choice wins: leave the ignore rules as they are, write memory and reports locally only, and never force-add them.

## Run Report and State Update

At end of successful run:

1. Write a run report to:
   `docs/dreams/dream-YYYYMMDD-HHMMSS.md`

Report must include:

- summary of findings
- files touched
- adds/updates/removals count
- contradictions resolved

2. Update state files:

```bash
date +%s > docs/dreams/.last-dream-epoch
rm -f docs/dreams/.dream-pending
```

## Safety

- Do not delete memory without replacement or archival note.
- Prefer conservative merges when confidence is low.
- If uncertain, keep existing fact and annotate as needing review.

## Verification Checklist

After each dream run, verify:

1. `memory.md` exists and points to valid topic files.
2. No duplicate entries across `docs/memory/*.md`.
3. No obvious relative-date ambiguity where absolute date is known.
4. Run report exists in `docs/dreams/`.
5. `.last-dream-epoch` updated and `.dream-pending` removed.
