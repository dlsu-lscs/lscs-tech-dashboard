# LSCS Tech Dashboard

Shows LSCS leaders who owns each project deliverable, when it's due, and what is late or blocked. The tech division (about 30 people) uses it first.

- **Status:** Release 1 is built and tested with made-up data, but not connected to real services or deployed. Read `TASKS.md` for the current stage and `SPEC.md` for feature details before starting work.
- **Risk tier:** not decided yet. CQA / DevSecOps confirms it.
- **Project Manager:** not named yet (owns scope, priorities and acceptance criteria)
- **Tech Lead:** not named yet (reviews frontend and backend PRs)
- **Senior DevSecOps:** not named yet (reviews CI/CD, infrastructure, deployment and security PRs)
- **Stack:** TypeScript, Express 5, PostgreSQL, Drizzle ORM, Better Auth, and Next.js, hosted through Dokploy. Details are in `TECH_SPEC.md`

## Commands

- Install: `npm ci`
- Database: `npm run db:up`, `npm run db:migrate`, `npm run db:seed` (erases local data)
- Fill a deployed dashboard from GitHub: `node src/db/import-github.ts` in the API's terminal (see `docs/deploy-dokploy.md`)
- Run: `npm run dev:api` and `npm run dev:web`
- Everything CI checks: `npm run check`, then `npm run test:e2e`
- One API test file: `npx vitest run follow-ups` in `apps/api`
- New migration: edit `apps/api/src/db/schema.ts`, then `npm run db:generate`

## Which skill to use

- Writing stories or issues, starting work, branching, committing or opening a PR: load `lscs-contribute`
- Checking a change or reviewing a PR: load `lscs-review`
- Writing backend code: load `lscs-backend`
- Writing pages or components: load `lscs-frontend`
- Writing design issues or handoffs, or checking a build against its design: load `lscs-design-handoff`
- Promoting, deploying or preparing a launch: load `lscs-release`
- Turnover or documenting how the system is run: load `lscs-handover`

## Always

- The only permanent branches are `dev`, `staging` and `main`. Make a temporary branch from `dev` for each task and open a PR to `dev`. Never push directly to `dev`, `staging` or `main`.
- Never read `.env` files, even if asked. Use `.env.example` for variable names.
- Never print or share credentials, or student and member data.
- Contributors may use only the AI services in the LSCS approved list: https://github.com/alecbnono/lscs-skills/blob/main/docs/approved-ai.md
- Ask before pushing, opening a PR, adding a dependency, or running anything that deletes data.
- Say what you ran and what happened. Never claim a check passed without running it.
- Explain changes simply enough that the contributor can explain them to a reviewer.

## Project notes

- **Look:** consistent with LSCS OMS and LSCS CMS: shadcn's dashboard layout, its neutral greys, and the Inter font. Dark by default, with a light option. LSCS blue is for actions, gold for what needs attention or is selected. Red is only for late, blocked, and errors. The colors are at the top of `apps/web/src/app/globals.css`, and text must keep WCAG AA contrast in both themes.
- Node.js runs the API's TypeScript directly. Import with the `.ts` ending, and don't use enums or parameter properties.
- Alarms and whose turn it is are worked out each time, never stored. Whose turn it is always comes from `features/projects/ladder.ts`.
- GitHub stories change deliverables only through `features/deliverables/github.ts`. It has to stay safe to run again at any time.
- Anything that reads `follow_ups` must go through `visibleTo` in `features/follow-ups/service.ts`.
- Changes to a deliverable go through `change()` in `features/deliverables/service.ts`, which locks it first.

- Never score, rank or compare individual people. Measures are by project and team only.
- Never store contact numbers or student IDs. Match people by email, not by any ID from LSCS Core.
- Follow-up records (feature 16) are visible only to the member, their lead and head, and the division head. Never use them in analytics, AI insights or reports.
- LSCS Core decides who can use the dashboard and their roles (`division_head`, `head`, `admin`) when it's connected. Each permission check reads those roles, never position codes. Until then, the division head and admins add them in the Admin page, and only the division head can add heads or change a head's or admin's access. Code and pull requests stay in GitHub, and GitHub access is read-only.
- Core, GitHub and Discord can each be turned off with `INTEGRATIONS`. Their settings are only required when they're on. Discord is off for now, so no pings are prepared.
- Only a Project Manager closing a story by hand counts as checked. A merged pull request or a project board closing it means ready to check.
- Nobody decides about their own late work, except the division head. Exam mode only pauses pings.
- A deliverable's original date can't be changed. Late means from the day after the due date, in Manila time.
