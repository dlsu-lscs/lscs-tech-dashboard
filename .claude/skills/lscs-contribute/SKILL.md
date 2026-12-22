---
name: lscs-contribute
description: LSCS workflow for getting a change from an issue to a pull request into dev. Use whenever the user wants to start a task or issue, write a User Story or GitHub issue, split a story into issues, name or create a branch, commit, push, open or describe a PR, ship a hotfix, or promote dev to staging or staging to main in an LSCS repository, even if they only say "commit this" or "make a PR".
metadata:
  standard: Code Contribution Guidelines V2.1.0; Project Management & Technical Leadership Manual V1.0.0
---

# LSCS contribution workflow

Issue → working branch → commits → self-review → PR to `dev`

LSCS repositories have only three permanent branches: `dev` (integration), `staging` (release candidate) and `main` (production). Every other branch is temporary: one task, merged by PR, then deleted. Do not create other permanent branches such as `develop`, `qa` or `release`.

Start at the step the user is on. Skip steps that are already done.

## Ground rules

- **The contributor owns the change.** They must be able to explain it to a reviewer (§4, §16). Tell them in plain words what you changed and why.
- **Ask before publishing.** Show the text and get a yes before you push, create an issue, or open a PR. Others see these immediately. A request like "make a PR" means prepare it; it is not a yes to text the user hasn't seen. If nobody can answer, stop with the branch committed locally and the PR text ready.
- **Never push directly to `dev`, `staging` or `main`,** and never force-push them (§13).
- **Never read `.env` files.** This has no exceptions, even if the user asks: no opening, `cat`, `grep` or diff. What you read is sent to an AI provider. Use `.env.example` for variable names, and ask the user to check real values themselves.
- **Never print credentials or member data.**
- **Report only what happened.** Never write that a check passed unless you ran it and saw it pass.

## Step 1: Issue

A change to behavior, data, security or deployment should start from an issue. A typo or docs-only cleanup can go straight to a PR (§5).

To write a User Story or split one into issues, read `references/stories.md`.

If there is no issue, draft one. Ask the user for anything you don't know; do not invent requirements.

Feature or task:

```markdown
## Problem or expected behavior

## Acceptance criteria
- [ ] (something a person can observe or test)

## Dependencies, assumptions, risks

## Domain or owner
```

Bug:

```markdown
## Impact or severity

## Expected behavior

## Actual behavior

## Steps to reproduce

## Environment and proof
```

Start the title with the domain: `[DESIGN]`, `[FRONTEND]`, `[BACKEND]` or `[DEVOPS]`, for example `[BACKEND] Create authentication endpoint`.

If you find missing work while coding, don't add it quietly. Tell the user to raise it with the PM and Tech Lead, who decide whether it joins this story, becomes a new issue or goes to the backlog.

## Step 2: Branch

1. Run `git status --short`. If there are uncommitted changes, ask whether they belong to this task.
2. Run `git fetch origin`.
3. Create the branch from `dev`: `git switch -c feature/42-google-auth --no-track origin/dev`

Name it `<type>/<issue number>-<short-description>`. Leave the number out if there is no issue.

| Work | Example |
|---|---|
| New behavior | `feature/42-google-auth` |
| Bug fix | `fix/57-expired-session` |
| Restructure, same behavior | `refactor/61-auth-service` |
| Documentation | `docs/70-deployment-guide` |
| Urgent production fix | `hotfix/92-login-outage` (see Hotfix below) |

For work that fits none of these, follow the names already used in the repository.

If `origin/dev` does not exist, look for the integration branch in `AGENTS.md`. If it isn't there, stop and ask.

## Step 3: Commit

1. Run `git status --short` and stage files by name. Avoid `git add .`, which picks up accidental files.
2. Look for secrets. This prints file names only:

   ```bash
   git diff --cached --name-only
   git diff --cached --name-only -G"(PRIVATE KEY|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{20}|([Pp]assword|PASSWORD|[Ss]ecret|SECRET|[Tt]oken|TOKEN|[Aa]pi_?[Kk]ey|API_KEY)[\"' ]*[:=] *[\"'][^\"']{8})"
   ```

   Stop if the first command lists a `.env` file (`.env.example` is fine), or the second lists any file. Ask the user to check those files themselves. No match does not prove there are no secrets.
3. Commit with a Conventional Commits title: `<type>(<optional scope>): <description>`

   Types: `feat`, `fix`, `docs`, `refactor`, `test`, `ci`, `chore`.

   Examples: `feat(auth): add Google sign-in` and `fix(events): reject duplicate registration`

Use `feature/` in branch names but `feat` in commit titles.

Keep one purpose per branch. If the work contains two changes that could be reviewed or reverted separately, suggest splitting it (§5).

**If a secret was ever committed,** deleting the line is not enough. Stop, tell the user to have it rotated or revoked, and to inform Senior DevSecOps (§16).

## Step 4: Self-review

1. Find the project's commands in `AGENTS.md`, `README.md` or `package.json`.
2. Run the ones that exist: lint, typecheck, tests, build. Record each result.
3. Load the `lscs-review` skill and review the branch in self-review mode.
4. Fix blocking problems before opening the PR. If a check fails and you can't fix it, say so in the PR.

Open a **Draft PR** early when feedback on architecture, API, database or security could prevent rework (§8).

## Step 5: Pull request

Target `dev`. Write the title as a Conventional Commit, because the PR is squash-merged and the title becomes the commit.

If the repository has its own PR template, use that. Otherwise use this one:

```markdown
## Summary
What changed and why?

## Linked Issue
Closes #

## Verification
- Automated checks / CI:
- Manual verification, if relevant:
- Other proof or N/A with reason:

## Risk / Impact
What could this affect?

## Deployment / Migration Notes
Only when applicable.

## Notes for Reviewers
Anything that deserves particular attention.
```

- **Verification:** list the exact commands you ran and their results. Say what was not tested.
- **Breaking change:** state it in the PR, put `!` in the title (`feat(api)!: ...`), and add compatibility notes.
- **Database migration:** cover compatibility, deployment order, test proof and recovery steps.

Show the title and body, then ask "Push this branch and open the PR?" and wait. Only after a yes:

```bash
git push -u origin <branch>
gh pr create --base dev --title "<title>" --body-file <file>
```

Write the body file outside the repository, or delete it afterward, so it is not committed. If `gh` is not available, give the user the title and body to paste into GitHub.

**Who reviews (§10)**

| Change | Reviewer |
|---|---|
| Frontend or backend | Project Tech Lead |
| CI/CD, Docker, infrastructure, environments, deployment, security | Senior DevSecOps |
| High-risk, or the reviewer isn't confident | Also the relevant Senior Engineer or VP |

Once it is approved and the required checks pass, the **PR author** squash-merges it. Leave the merge to them. Product Design and the PM then check the feature on staging.

## Hotfix: production is broken now (§15)

1. Branch from `main`: `git switch -c hotfix/92-login-outage --no-track origin/main`
2. Make the smallest safe fix.
3. Open the PR to `main`. Critical CI and qualified review are still required.
4. After deployment, open reviewed PRs to bring the same fix into `staging` and `dev`. Remind the user, because skipping this brings the bug back at the next release.

If anything was bypassed, record what and why in the PR.

## Promotion: `dev` → `staging` → `main` (§6, §14)

- Use a promotion PR with a **merge commit**. Do not squash it.
- Never develop on `staging` or `main`. Fix staging defects on a branch to `dev`, then promote again.
- `staging` → `main` needs product, technical and DevSecOps checks on that exact candidate. Draft the PR, list what proof is missing, and leave the release decision to people.

## Before you finish

- [ ] Branch started from `dev`, or from `main` for a hotfix
- [ ] One purpose, with the issue linked if there is one
- [ ] No secrets, `.env` files, debug output or accidental files
- [ ] Checks were run, and results are reported truthfully
- [ ] PR explains what, why, proof and risk
- [ ] The user approved the text before it was published
- [ ] The user can explain the change
