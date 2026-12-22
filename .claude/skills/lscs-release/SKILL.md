---
name: lscs-release
description: Check whether an LSCS system is ready to release and write the release record. Use when the user wants to promote dev to staging or staging to main, deploy to production, prepare a launch or event, asks "can we release this?", or needs release evidence, a go/no-go summary, or a rollback plan.
metadata:
  standard: CQA / DevSecOps Engineering Standard V2.1.0; Project Management & Technical Leadership Manual V1.0.0
---

# LSCS release check

Your job is to collect proof and show what is missing. **People make the release decision.** Never merge a promotion, deploy, or declare a GO yourself.

## Rules

- Count something as proven only if you saw the result or the user gave you a link to it. "It should work" is not proof.
- No proof for a required check means **NO-GO** (§13).
- A deadline is not a reason to drop a required safeguard. Suggest changing the scope, date or approach instead.
- Never read `.env` files or ask for secret values. Ask where a secret is stored and who owns it.

## Step 1: Pin down the release

1. Find the risk tier in `AGENTS.md`. If there is none, ask; do not guess. The project team and CQA / DevSecOps assign it, and Senior CQA / DevSecOps confirms Tier 3 (§2).
2. Record the exact commit:

```bash
git fetch origin
git rev-parse origin/staging
git log --oneline origin/main..origin/staging
```

For `dev` → `staging`, use `origin/dev` and `origin/staging` instead.

3. From the changes, list any migrations, new configuration, and breaking changes.
4. Read the changed code and ask whether it can work in production. Look for anything it needs that the repository doesn't provide, such as a table, database function, variable, route or start file. List each one as missing proof until someone confirms it exists there.

## Step 2: Check what the tier needs

| Proof | Tier 1 | Tier 2 | Tier 3 |
|---|---|---|---|
| CI passed on this exact commit | Yes | Yes | Yes |
| Secrets stored safely | Yes | Yes | Yes |
| Each story in this release passed the PM's acceptance check on staging, and the design check if it changed the interface | Yes | Yes | Yes |
| PM, Tech Lead and Senior DevSecOps each confirmed (Step 3) | Yes | Yes | Yes |
| Integration and migration tests | | Yes | Yes |
| Dependency and secret scans | | Yes | Yes |
| Production image builds, if it uses containers | | Yes | Yes |
| Critical flow works on staging | | Yes | Yes |
| Monitoring in place | | Yes | Yes |
| Backup and restore steps, if it stores important data | | Yes | Yes |
| Rollback or recovery plan | Yes | Yes | Yes |
| End-to-end tests of critical flows | | | Yes |
| Load and simultaneous-action tests | | | Yes |
| Backup actually restored | | | Yes |
| Incident lead and backup operator named | | | Yes |
| Senior or VP launch approval | | | Yes |

For `dev` → `staging`, check only CI, builds and migrations; the rest happens on staging. For `staging` → `main`, remember that everything on `staging` ships, including stories nobody has validated yet. List those as missing proof. If staging shows a problem, it needs a new issue, a fix through `dev`, and a retest on staging.

For Tier 3, also confirm that someone other than the original developer can deploy, pause and roll back, and that operators rehearsed on real devices and the venue network if those matter (§14).

## Step 3: Write the record

```markdown
# Release record: <system>, <date>

**Promotion:** staging → main
**Commit:** <full hash>
**Build or image:** <tag or digest, if there is one>
**Tier:**
**Status:** NO-GO, missing proof | Proof complete, awaiting decision

## Confirmations
Filled in by each person, never by an agent.
| Who | Confirms | Name and date |
|---|---|---|
| PM | Scope, milestone goals and acceptance criteria are met | |
| Tech Lead | Frontend and backend work together and are technically ready | |
| Senior DevSecOps | Deployment, CI/CD, infrastructure, environment and security are ready | |
| Senior or VP (Tier 3) | Launch is approved | |

## What is changing

## Proof
| Check | Result | Link or evidence | Checked by, and when |
|---|---|---|---|

## Missing or failed

## Deployment
Order, migrations and configuration needed:

## Rollback
Last good commit, steps, and what happens to data if a migration ran:

## Approved exceptions
Risk, reason, owner, temporary safeguard, approver, expiry date:

## After deployment
- [ ] Readiness check passes
- [ ] Critical flow tested in production
- [ ] Errors and resources watched, by whom and until when
```

Write "unknown, ask <role>" where you have no answer. Never fill a gap with something plausible.

## Step 4: Report

Start with the status, then the missing items in order of risk, each with who can provide it. To open the promotion PR, load `lscs-contribute`.
