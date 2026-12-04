<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Nexora Agent Instructions

## Product positioning (do not drift)

Nexora is an **open-source inter-enterprise goods traceability platform**: each organization self-hosts and keeps its **own PostgreSQL**; partners exchange authenticated trace events via API Gateway. Product/lot/warehouse/document modules (M02/M03) **generate** trace data. Do **not** introduce Nexora as a generic “ERP system” in README, pitches, or new docs. Prefer: Private Database + inter-enterprise events. See `README.md`, `documents/guides/VALUE-AND-MARKET.md`, `documents/guides/TRUST-AND-LIMITS.md`.

Do not claim EPCIS 2.0 compliance, absolute immutability against DB owners, Internet federation as already running, or closed G11 unless evidence says so.

## Read project context

Read only the sections needed for the task; search for headings or terms before opening long documents.

1. For behavior or architecture changes, consult the relevant sections of `documents/referents/SOURCE_OF_TRUTH.md` and `ARCHITECTURE.md`.
2. For a feature, read its module plan in `documents/plans/` and only the contracts it touches (`api-contracts`, `database-schema-v1`, `prisma-migration-spec`, `security`). Phase 00–13 is **closed**: do not wait on phase gates, do not invent `Pxx-Tyy` work queues, and do not create root `*-PLAN.md` task files. Use `documents/phase-plan/` only as historical evidence/contracts when needed.
3. Consult `CODING_RULES.md`, `FOLDER_STRUCTURE.md`, `MVC_DDD_LAYERING.md`, or `PLATFORM_CAPABILITIES.md` under `documents/referents/` when the affected layer or capability needs them.
4. Read `documents/referents/OLP_2026_ALIGNMENT.md` for contest-readiness work.

## MVP modules (Chapter 6)

| Code | Plan |
| --- | --- |
| Platform | `documents/plans/00-platform-dxos.md` |
| M01 | `documents/plans/M01-system-partner.md` |
| M02 | `documents/plans/M02-product-inventory.md` |
| M03 | `documents/plans/M03-trading-distribution.md` |
| M04 | `documents/plans/M04-traceability-federation.md` |
| AI01 | `documents/plans/AI01-ai-support.md` |

Build order and edges: `documents/plans/DEPENDENCIES.md`.
Closed phase archive (evidence/contracts only): `documents/phase-plan/README.md`.

## Token-efficient tool use

- Start code searches with file paths and narrow patterns (`rg --files`, then `rg -n` in likely directories). Read the needed range or symbol instead of dumping whole files, logs, or repository trees.
- The repo-local RTK hook in `.codex/hooks.json` condenses supported terminal output after Codex restarts and trusts the hook. Prefer its compact output for verbose status, diff, build, lint, and test commands. Use `rtk bypass <command>` if a filtered result lacks details needed to diagnose a failure or review a change. Check estimated command-output savings with `rtk gain`; do not treat that percentage as total conversation savings.
- When Serena MCP is available, activate `Nexora` (or the current repository path) and read Serena's initial instructions before semantic code work. Use symbol lookup, references, and symbol edits for multi-file code navigation or refactors. Keep ordinary `rg` and direct reads for documentation, configuration, or small exact-text tasks. Request only the symbol bodies and references needed for the change.
- Run the narrowest useful validation first. Expand tests or output only to resolve a concrete remaining risk. Keep final summaries brief and cite changed paths and verification results.

## Skills

Use project skills under `.cursor/skills/` when relevant:

- `nexora-implement-module`
- `nexora-domain-modeling`
- `nexora-federation-events`
- `nexora-ai-tools`

## Git branch before work

Tree: `main` ← `develop` ← `feature|fix|chore|docs|hotfix/*`. Phase integration branches (`phase-00`…`phase-13`) are **historical**; do not open new phase workstreams.

1. Run `git branch --show-current` and `git status --short --branch`.
2. Do not commit or push directly to `main` or `develop`.
3. Default: branch from `develop` as `feature/<slug>`, `fix/<slug>`, `chore/<slug>`, or `docs/<slug>`; PR → `develop`.
4. If the tree is dirty with unrelated changes, stop and report unless the user already directed a switch/stash.
5. Hotfix: `hotfix/*` → `develop` when the user says so.

See `.cursor/rules/nexora-git-branch.mdc`.

## Hard constraints

- Self-hosted single-org per instance (one org = one install = one PostgreSQL); not SaaS multi-tenant shared DB. Inter-org = federation events, not shared schema.
- Stack: Next.js + TypeScript + PostgreSQL + **Prisma** (Chapter 7.12 / D03) — not Laravel, not a second ORM.
- Thin Controller / Application+Domain / Prisma Repository only — no fat routes, no `prisma` in domain.
- License: GNU AGPL v3 only (`AGPL-3.0-only`). Preserve the full `LICENSE`; add SPDX notices to authored source files before release.
- Contest core: headless Identity/SSO, API Gateway, structured/unstructured data, and executable Workflow. The Next.js UI/API is the **tier-3 business app**; DX-Lab is the tier-2 H-P-D-I workspace — neither replaces proof of the headless core.
- Do not expand MVP with finance/CRM/full POS/production.
- Target folders: `contexts/system|catalog|inventory|trading|traceability|federation`, `services/core-data`, `services/ai`, `apps/dx-lab`. Legacy `sales|finance|procurement|master-data` scaffolds are not the standard.

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, from this file's directory run `npx --no-install next internal agent-feedback-instructions` once without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->

@RTK.md
