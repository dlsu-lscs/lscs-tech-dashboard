# LSCS Tech Dashboard: technical spec

**Status:** built, and waiting for a qualified review. Differences from the first draft are under [As built](#as-built)
**Last updated:** January 1, 2027
**Covers:** Release 1, which is features 5, 16, 7, 8 (pings), 1, and 11 (weekly summary) in [SPEC.md](SPEC.md)
**Follows:** Backend Standard V2.1.0, Frontend Manual V1.0.0, CQA / DevSecOps Standard V2.1.0

## Overview

```
Browser
   |  one address, HTTPS
Traefik (Dokploy)
   |-- /api/*  -->  API (Express)  -->  PostgreSQL
   |-- /*      -->  Web (Next.js)

API --> LSCS Core      people and roles, hourly and as each person uses it
API <-> GitHub App     issues and pull requests, read-only
API --> Discord bot    pings and the Saturday summary
```

- **The API makes every decision** about data, permissions, late work, and pings. It's the only part that connects to the database.
- **The web app only shows and collects information.**
- **Both share one address,** so sign-in cookies work without cross-site settings (CORS).

## Stack

| Part | Choice | Notes |
|---|---|---|
| Language | TypeScript, strict | Better Auth needs ES modules, so both apps use them |
| Runtime | Node.js 26 LTS | Supported until April 2029 |
| Packages | npm workspaces | One lockfile for the repo |
| API | Express 5 | |
| Database | PostgreSQL | |
| Database access | Drizzle ORM and its migrations | In the API only |
| Sign-in | Better Auth | Server in the API, client in the web app |
| Web | Next.js, Tailwind CSS, shadcn/ui, React Icons | |
| API data in pages | TanStack Query | |
| Validation | Zod | Shared by both apps |
| Forms | React Hook Form + Zod | For the deliverable form. Simple forms stay plain |
| Tests | Vitest, Cypress | Postman is for trying things out, not proof that they work |
| Quality | ESLint, Prettier | |
| Delivery | Docker, GitHub Actions, Dokploy | |

**From your lists, but not used yet**
- **Mongoose:** only works with MongoDB. This data is full of relationships and limits, which PostgreSQL enforces better.
- **Zustand:** add it when distant components need to share state. TanStack Query and the URL cover Release 1.
- **Framer Motion:** add it when an approved design needs animation.

## Repository

```
apps/
├── api/
│   └── src/
│       ├── features/      # projects, deliverables, follow-ups, people, pings
│       ├── integrations/  # core, github, discord
│       ├── db/            # schema and migrations
│       ├── auth.ts
│       └── server.ts
└── web/
    └── src/
        ├── app/           # pages
        ├── components/    # shared, with shadcn in ui/
        ├── features/      # same names as the API
        └── lib/
packages/
└── shared/                # Zod schemas and types used by both
```

In the API, each feature has a **route** (HTTP and validation), a **service** (rules and transactions), and a **repository** (database queries). Rules such as "is this late?" are plain functions with no database or HTTP in them, so they're easy to test.

## Data

Times are stored in UTC. Due dates are stored as dates only, and "late" is worked out in Manila time.

| Group | Tables | Holds |
|---|---|---|
| **Calendar** | `officer_years`, `terms`, `exam_modes` | The 41st LSCS, its terms, and paused dates |
| **People** | `people`, `positions`, `linked_accounts` | Name, DLSU email, position and committee per officer year, GitHub and Discord accounts |
| **Teams** | `teams`, `team_members` | The 5 teams, who leads each, and what a team without a project is doing |
| **Projects** | `projects`, `project_assignments`, `project_stage_changes`, `launch_dates`, `releases` | Stage, and per officer year the team, Project Manager, Tech Lead and head. Every launch date that was set, and every answer about what shipped |
| **Deliverables** | `deliverables`, `date_changes`, `blockers`, `updates`, `decisions` | The work, plus a history that is only added to |
| **Follow-ups** | `follow_ups` | Private records for feature 16: missed dates, and workload check-ins |
| **GitHub** | `repos`, `issues`, `pull_requests`, `sprints`, `sprint_issues`, `webhook_deliveries` | A copy of what the dashboard needs to show |
| **System** | `notifications`, `sync_runs`, `role_grants` | Pings, sync history, and dashboard roles |

Better Auth adds its own `user`, `session`, `account`, and `verification` tables.

**`deliverables`**

| Column | Notes |
|---|---|
| `project_id`, `title` | |
| `owner_id`, `head_id` | People. Owner can be empty until someone accepts |
| `acceptance` | `pending`, `accepted`, or `declined` |
| `original_due_on` | Set when the owner accepts. Never changes |
| `due_on` | Changes only together with a new `date_changes` row |
| `progress` | `on_track`, `at_risk`, or `done` |
| `done_at` | |

**Not stored, because they'd go out of date:** "not ready", "late", "blocked", "times moved", whose turn it is to act, and every alarm. They're worked out from the records above each time.

### Rules that must never break

| Rule | How it's protected |
|---|---|
| At most 5 active projects | One transaction that locks the officer year, counts, then activates. Two people clicking at once can't go over the limit |
| The original date never changes | A database trigger rejects the change |
| Every date change has a reason | Required column, saved in the same transaction as the new date |
| Nobody gets work without accepting it | Only the proposed owner can accept |
| One miss opens one follow-up | Unique on deliverable, due date and kind |
| One merge is confirmed once | A transaction that locks the project, and looks again at what's still waiting |
| GitHub never overwrites a newer decision | Each closing of a story is acted on once, after locking its deliverable |
| Extensions stay within the limit | Counted per person and term, inside a transaction that locks that person's row |
| A ping is recorded once | Unique key, such as `late:<deliverable>:<due date>` |
| A GitHub event is handled once | Unique GitHub delivery ID |

## Sign-in and permissions

**Sign-in**
1. Better Auth handles Google sign-in and only accepts verified `dlsu.edu.ph` accounts, using its `hd` setting.
2. LSCS Core is asked about that person right then. Without a dashboard role there, no account is created. While Core is off, the list in the Admin page decides.
3. Every request checks that the person is still active, and asks Core again once its last answer is 5 minutes old. So a change in Core, such as a new role or someone removed, shows within minutes.
4. Sessions use secure cookies that scripts can't read. Google access is limited to name and email.

**Who can do what**

**Lead** means the project's Project Manager or Tech Lead. **Own project** for a head means one they're named for.

| Action | Member | Lead (own project) | Head | Division head | Admin |
|---|---|---|---|---|---|
| See projects and deliverables | Yes | Yes | Yes | Yes | Yes |
| See team cards and alarms | - | Own project | All | All | - |
| Update or accept a deliverable | Own only | Own only | Own only | Own only | - |
| Create deliverables | - | Yes | Yes | Yes | - |
| Decide on late work, never their own | - | Yes | Own project | All, and their own | - |
| Confirm what shipped | - | Yes | Own project | All | - |
| Set the first launch date | - | Yes | Own project | All | - |
| Move a launch date | - | - | Own project | All | - |
| Change a project's stage | - | - | - | Yes | - |
| See a follow-up record | Own only | Step 1 they handle | Own area | All | **No** |
| Turn on exam mode | - | - | - | Yes | - |
| Manage teams, roles, and linked accounts | - | - | - | Yes | Yes |

- Permissions are checked in the API for the specific record. Hiding a button isn't enough.
- **Head, division head and admin are roles that LSCS Core gives,** while it's connected. Core works them out from positions: the EVP for Technology is `division_head`, and the VPs and Deputy VPs of the Technology committees are `head`. Admins are given one by one. AVPs are not heads.
- **Project Manager, Tech Lead and a project's head** are named in the dashboard. Being named as head only counts while Core still gives them `head` or `division_head`.
- Roles are kept for one officer year and end with it. While Core is off, the division head gives them in the Admin page.
- Someone who opens a follow-up they can't see gets "not found", so the page doesn't reveal that it exists.

## API

Everything is under `/api/v1`, except sign-in (`/api/auth/*`).

| Endpoint | Purpose |
|---|---|
| `GET /me` | Who I am, my roles, and my commitments |
| `GET /attention` | What needs a decision, limited to what I can see |
| `GET /projects`, `GET /projects/:slug` | Project list and details |
| `GET /teams` | A card for each active project I can see, with its alarms |
| `PATCH /projects/:id/stage` | Activate, pause, or stop, with a reason |
| `PUT /projects/:id/assignment` | Name the team, Project Manager, Tech Lead and head |
| `POST /projects/:id/releases` | Say whether what was merged to `main` is live |
| `POST /projects/:id/launch-dates` | Set or move the launch date |
| `POST /projects/:id/deliverables` | Propose a deliverable to an owner |
| `POST /deliverables/:id/acceptance` | Accept or decline |
| `POST /deliverables/:id/updates` | The weekly update |
| `POST /deliverables/:id/extensions` | Ask for more time |
| `POST /deliverables/:id/blockers`, `DELETE /blockers/:id` | Mark blocked or clear it |
| `POST /deliverables/:id/decisions` | Help, cut scope, move the date, or reassign |
| `PUT /deliverables/:id/issues` | Link GitHub issues |
| `GET /sprints`, `GET /sprints?project=slug` | Sprints, and what each one missed |
| `GET /follow-ups`, `PATCH /follow-ups/:id` | Handle a step, skip it with a reason, or respond to it |
| `GET /admin/integrations` | Sync status and errors |
| `POST /webhooks/github` | Events from GitHub |
| `GET /health/live`, `GET /health/ready` | Is it running, and is it ready |

**Errors** all have the same safe shape ([RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html)) with a request ID, and never include database messages or internal details.

| Situation | Status |
|---|---|
| Invalid input | 400 |
| Not signed in | 401 |
| Not allowed | 403, or 404 for follow-ups |
| Fourth active project, already accepted, or no extensions left | 409 |

**Sent twice?** Accepting, activating, or clearing something that's already done changes nothing more. Buttons are also disabled while a request is running.

## Integrations

Every outside call has a 5-second timeout. If one fails, our own data is still saved and the last good copy stays in use.

### LSCS Core: as each person uses the dashboard, plus an hourly sync

- Core decides who can use the dashboard, and is asked with the dashboard's own key, made on its Connected tools page.
- **Each person:** `POST /member`, when they sign in and on their next request once the last answer is 5 minutes old. This is the same as LSCS Docs. It waits 2 seconds at most. If Core fails, the last answer is kept and nobody waits on it again for a minute.
- **Everyone, hourly:** `GET /members`. It's still needed because people have to be listed before they first sign in, to be given work, and it's what saves positions.
- **Everyone with a dashboard role in Core gets in,** and nobody else does. Officers in other divisions come back without one and are left out. Core's rules give the roles: `member` for AVPs, Committee Trainees and Junior Officers of Technology, `head` and `division_head` as above, and `admin` given to one person at a time. Regular members need `member` given to them, because Core returns only officers and people with a role.
- Core's roles replace the year's roles in the dashboard, including any given there before Core was connected.
- The sync keeps only the name, email, position, committee and roles, and throws the rest away before saving or logging. People are matched by email.
- **Safety checks:** nobody is deactivated, and an admin is told, if Core returns nobody with a dashboard role, nobody with `division_head`, or over 20% of people disappear at once. At the yearly officer change, an admin confirms the sync by hand. The check on each person can't take `division_head` from the last one who has it. They lose it once the next division head signs in or is synced.

### GitHub: webhooks, plus an hourly check

- An LSCS-owned GitHub App with read-only access to issues, pull requests, and repository details, on selected repos only. Sprints also need read-only access to the organization's project boards.
- The webhook route checks GitHub's signature against the raw request, saves the event, and answers right away. Processing happens afterward.
- The hourly check fills in anything missed.
- **Sprints** are read in full during the hourly check, from board Iteration fields and milestones with "Sprint" in their name. GitHub forgets which sprints an issue used to be in, so `sprint_issues` keeps a row after the issue leaves. History starts from the first sync.
- **The shared sprint** is the Iteration field on one organization board, named by `GITHUB_SPRINT_BOARD`. It's read once an hour, including sprints nothing is in yet. If it can't be found, the last copy stays and the Admin page says why.
- **Stories** update deliverables in `features/deliverables/github.ts`. It compares the two as they are now, every minute, so a missed event is made up for and running it twice changes nothing.
  - GitHub's events don't say how an issue was closed, so the dashboard asks about each closed story once. Closed by hand by the Project Manager means done. By a pull request, a board, or anyone else means ready to check.
  - The `blocked` label on a story or its sub-issue blocks the deliverable, and only taking the label off clears it.
  - Pull requests count as activity when they close the story or one of its sub-issues. Bots never count.
- **Shipping** is asked about after people merge to `main`. GitHub can't tell us that it's live.
- If boards can't be read, milestones still sync, and the pages say boards are missing.
- If the last good sync is over 3 hours old, pages show a warning, and alarms and pings that depend on GitHub wait.

### Discord: a bot instead of webhooks

- **Why a bot:** it needs one secret instead of one per channel, and it can send private messages. A webhook can only post in a channel, where the whole team would see someone's late notice.
- It only sends messages. It doesn't read any.
- **DMs are opt-in:** members get them after pressing "Connect Discord". Everyone else is pinged in their team's private channel.
- **Follow-ups are never described in Discord.** The message only says there's something to read in the dashboard.
- Only the intended people can be pinged, even if a title contains `@everyone`.

## Scheduled work

These run inside the API. A PostgreSQL lock makes sure only one copy runs at a time.

| Job | When (Manila) |
|---|---|
| Send waiting pings | Every minute, 8 AM to 9 PM |
| Handle saved GitHub events, then update deliverables from their stories | Every minute |
| Find what's due, late, blocked, or not updated | Hourly |
| Check GitHub for missed changes | Hourly |
| Sync people and roles from Core | Hourly |
| Post the summary | Saturday, 9 AM |
| Delete follow-up records | When the officer year ends |

- Each run looks at the current state instead of counting on the last run, so a restart doesn't lose anything.
- Finding a problem and sending the ping are separate steps. If Discord is down, the ping waits and is retried up to 5 times, then an admin sees it.
- If the app crashes at the exact moment of sending, a ping could arrive twice. That's better than it never arriving.

## Web app

| Page | Who | Shows |
|---|---|---|
| `/sign-in` | Everyone | Google sign-in, and a clear message if the account isn't a member's |
| `/` | Everyone | Leaders see a card for each team, then what needs attention. Members see their own commitments |
| `/projects`, `/projects/[slug]` | Everyone | Projects, launch date, what shipped, deliverables, and reviews waiting |
| `/sprints` | Everyone | Each project's sprints, what was missed, and the backlog |
| `/deliverables/[id]` | Everyone | Details, history, and the actions I'm allowed to take |
| `/me` | Everyone | My record, extensions left, and connected accounts |
| `/follow-ups` | Leads, heads, division head | Steps waiting for me |
| `/admin` | Admin, division head | Teams, roles, exam mode, and integrations |

- Every page that loads data handles loading, error (with "Try again"), empty, and success.
- Pages stay on the server by default. Only the interactive parts run in the browser.
- Filters are kept in the URL, so a filtered view can be shared.
- Late and blocked are shown with words and an icon, not color alone.
- **Phones first** for the weekly update and accepting work. Members will mostly open these from Discord.
- **Look:** consistent with LSCS OMS and LSCS CMS: shadcn's dashboard layout, neutral greys, the Inter font, and OMS's sign-in page. Dark by default. LSCS blue and gold are only accents.
- **There's no approved design yet.** Product Design needs to check this one, starting with `/`, `/deliverables/[id]`, and `/me`.

## Testing

| What | How |
|---|---|
| Late, at risk, and follow-up rules | Vitest unit tests, including midnight in Manila, and each reason a miss doesn't count |
| Limits and transactions | Vitest against a real PostgreSQL database, with simultaneous requests for the project and extension limits |
| Every protected endpoint | Signed out, **the wrong person**, invalid input, and success |
| Follow-up privacy | A test for every role that must *not* see a record |
| Core, GitHub, and Discord | Saved made-up responses, including timeouts, bad data, and an empty member list |
| Main journeys | Cypress: accept a deliverable, post an update, ask for more time, decide on late work |

- Tests refuse to run unless the database name ends in `_test`.
- Test data is made up. Never copy real members into tests.
- Cypress creates its own session in the test database, so there's no test sign-in route that could reach production.

## Delivery

**Suggested risk tier: 2,** a normal production system for officers that holds personal data. CQA / DevSecOps confirms it.

- **Branches:** working branch, then `dev`, `staging`, and `main`.
- **Every pull request:** lint, format, types, tests with PostgreSQL, build, and scans for secrets and vulnerable packages. Start from the Node templates in `lscs-infra`, and update their Node version from 20 and 22 to 26.
- **Images:** one for the API and one for the web app, without root access.
- **Database changes:** run as a separate step before the new version starts, with their own database account. The app's account can't change tables.
- **Backups:** daily, kept for 30 days, with a test restore before launch. Deleted follow-ups remain in backups until those expire.
- **Logs:** request IDs and errors, with no names, emails, or message text.

**Settings** (names only, real values in Bitwarden). The API refuses to start if one is missing.

`DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `CORE_API_URL`, `CORE_API_KEY`, `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_WEBHOOK_SECRET`, `DISCORD_BOT_TOKEN`, `DISCORD_HEADS_CHANNEL_ID`. `GITHUB_SPRINT_BOARD` is optional

## Build order

| By | Build |
|---|---|
| **Week 2** | Repo, CI, and staging. Data, sign-in, Core sync, projects, deliverables, accepting, updates, and extensions |
| **Week 4** | GitHub App, Discord bot, pings, exam mode, and the Saturday summary |
| **Week 6** | Needs attention page, follow-ups, backup test, and running guide |

Get the sign-in, permission, and follow-up code reviewed by a Senior Backend Engineer, not only the Tech Lead.

## As built

**Added while building**
- **Ready to check:** owners mark work as ready, and someone else confirms it works. Waiting for that check never counts as late.
- **Silent miss, exactly:** no update in the 3 days before the due date, and nothing that excuses it.
- **Emergencies:** up to 14 extra days. No reason is asked for or saved.
- **First setup:** a command creates the first officer year and division head.

**Different from the draft**
- Lists have a maximum length instead of pages. The division has about 30 people and up to 5 active projects.
- The API runs its TypeScript directly in Node.js, so it has no build step.

**Added for the first deployment**
- **Adding people by hand:** while LSCS Core isn't connected, the division head and admins add people in the Admin page and can remove their access. Only the division head adds heads or changes a head's or admin's access. Once Core is connected, its member list and roles replace these, and the Admin page refuses changes to people, access and roles.
- **Dormant integrations:** Core, GitHub and Discord are each turned on with `INTEGRATIONS`, and their settings are only required when they're on. While Discord is off, no pings are prepared, so turning it on later doesn't send a backlog.

**Added January 1, 2027**
- Deliverables that follow their GitHub stories, one shared sprint, launch dates and confirming what shipped, team cards with alarms, and the ladder in `features/projects/ladder.ts` that decides whose turn it is.
- **Changed:** the Project Manager decides on late work first, instead of the head. Exam mode only pauses pings, and no longer excuses a missed date.

**Not built yet**
- A separate view for the President and EVPs. For now, give them the division head role if they need one.
- Deployment tracking
- Backups, monitoring, and staging, which need the server

**LSCS Core** was tried on December 29, 2026 against its real code (the Rust version on `dev`), run locally with made-up officers. Not yet against a deployed Core.

**Not tested against the real thing:** the GitHub App, GitHub project boards, Discord, and a full Google sign-in. Tests use made-up answers for all but Google. For Google, they check the sign-in request and who is allowed in.

## Decisions needed

| Decision | Who | Recommended |
|---|---|---|
| Discord bot or webhooks? | Division head, DevSecOps | Bot |
| Is an extension granted automatically? | Division head | Yes, up to 7 days, for the first 2 each term. After that, the Project Manager decides |
| Fixed 6-week cycles, or a date per deliverable? | Division head | This spec works with either. Cycles would add one table |
| Which positions are heads? | Division head | **Decided:** the EVP for Technology is division head. VPs and Deputy VPs are heads |
| Which role owns the Core API key? | Core maintainer | Unknown. Settle before week 1 |
| What's the risk tier? | CQA / DevSecOps | Tier 2 |
| What's the web address? | DevSecOps | Unknown. `dash.dlsu-lscs.org` is taken by Dokploy |

## Sources

- Better Auth: [Express](https://www.better-auth.com/docs/integrations/express), [Google and `hd`](https://www.better-auth.com/docs/authentication/google), [Drizzle](https://www.better-auth.com/docs/adapters/drizzle)
- [Node.js release schedule](https://github.com/nodejs/Release)
- [Discord: Create DM](https://discord.com/developers/docs/resources/user#create-dm)
