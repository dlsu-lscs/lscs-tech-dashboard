---
name: lscs-handover
description: Write or update the handover document for an LSCS system so next term's officers can run it. Use when the user mentions handover, turnover, transition, offboarding, end of term, a new maintainer taking over, a runbook, or asks to document how a system is run, deployed or recovered, or to retire a system.
metadata:
  standard: CQA / DevSecOps Engineering Standard V2.1.0, Backend Engineering Standard V2.1.0
---

# LSCS handover

The test for a good handover: an officer who has never met the team can run, fix and recover the system using only this document.

## Rules

- **Never include secret values,** and never read `.env` files. Write the variable's name, where its value is stored, and who owns it.
- **Never guess an owner, URL, schedule or procedure.** Write `UNKNOWN: ask <role>`. A wrong answer is worse than a visible gap.
- Prefer roles and team accounts over a student's personal account. Flag anything that depends on one person's account.

## Step 1: Collect from the repository

Read `README.md`, `AGENTS.md`, `docs/`, `.env.example`, the dependency file, the Dockerfile, CI workflows and migrations. Check recent work with `git log --oneline -30`. If `gh` works, list open issues and PRs.

## Step 2: Ask for what the code can't show

Ask in one short list, and accept "I don't know":
1. Who owns the product, the code and the infrastructure now, and who takes over?
2. Where is it deployed, and who can deploy and roll back?
3. Who controls the domain, sign-in provider, email, storage and any paid service?
4. Are there backups? Has a restore ever been tested?
5. What breaks most often, and what do you do about it?

## Step 3: Write `docs/handover.md`

```markdown
# Handover: <system>
Updated <date> by <name>. Risk tier: <tier>

## What it is
Purpose, users, and what happens if it goes down.

## Owners
| Area | Now | Next | Backup |
|---|---|---|---|

## How it works
Main parts, data flow, and other systems it needs.

## Run it locally

## Environments and releases
| Branch | Environment | URL | Who can deploy |
|---|---|---|---|

Deploy steps, rollback steps, and migrations:

Required checks, and who reviews what:

## Configuration and access
| Variable or account | Used for | Stored in | Owner | How to replace it |
|---|---|---|---|---|

## Monitoring and recovery
Logs, alerts, backup location and schedule, restore steps, date of the last tested restore:

## Common tasks
How to make someone an admin, add or fix content, and anything else officers do by hand. If there is no way to do it yet, say so.

## When something breaks
| Problem | How you notice | What to do |
|---|---|---|

Past incidents and who leads a new one:

## Known issues and unfinished work
Include bugs and risks you notice while reading the code, marked as not yet confirmed.

## Decisions worth knowing
Choices that look odd but have a reason.

## Access to remove or transfer

## Gaps
Every UNKNOWN above, with who should answer it.
```

If the repository already has some of this, link to it instead of copying.

## Step 4: Test it

1. List every `UNKNOWN`, most dangerous first: who can deploy, recover data and replace credentials.
2. Suggest that the next maintainer sets up, deploys to staging and rolls back using only the document, while the current one watches without helping.

## Retiring a system

List these for people to do; do not do them yourself: archive the code and docs, decide what data to keep or delete, remove deployments, DNS records, secrets, service accounts and access, then stop billing.
