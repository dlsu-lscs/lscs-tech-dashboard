# LSCS Tech Dashboard: feature specs

**Status:** draft for review
**Last updated:** December 21, 2026

One platform that connects LSCS's people, responsibilities, projects, activity, and performance data, so the organization is more transparent, accountable, and sustainable.

**Contents:** [Problem](#problem) · [Goals](#goals) · [Who uses it](#who-uses-it) · [Shared building blocks](#shared-building-blocks) · [Features 1-16](#feature-specs) · [Build order](#build-order) · [Success](#measuring-success) · [Open questions](#open-questions)

## Problem

Deadlines weren't set last term, work kept getting pushed back, and leaders found out late. Information about people, projects, and decisions is spread across GitHub, Google Drive, chats, and individual officers, so much of it is lost at every turnover.

In the 10 active project repos, from September 1 to December 21, 2026:

- 0 of 209 issues had a due date through a milestone. Dates kept only on GitHub project boards aren't counted.
- 71 of 209 issues (34%) had someone assigned.
- 29 of 50 reviewed pull requests (58%) got a first review within 48 hours.
- 29 of 90 pull requests (32%) were merged with no formal review.

**Who it starts with:** the tech division, about 30 people in 5 development teams.

## Goals

1. Every deliverable has one owner and one date.
2. Leaders learn about late, blocked, or stalled work within a day.
3. Any officer can find who is responsible for something in under a minute.
4. Reports come from real data instead of someone compiling them by hand.

**What it won't do**

- **Rank or score individual people.** Performance is measured by project and team. Follow-ups (feature 16) are private and never become a score.
- **Replace GitHub, Google Drive, or LSCS Core.** It connects them.
- **Hold product documentation, manuals, or handoffs.** Those live in `lscs-docs`.
- **Handle event paperwork.** Pre-Acts, Post-Acts, and finance documents belong to OMS.
- **Store contact numbers or student IDs.**

## Who uses it

| Role | Who | Can do |
|---|---|---|
| **Executive** | President, EVPs | See everything except private mentorship notes. Edit any project |
| **Head** | VPs and Deputy VPs of the Technology committees. The EVP for Technology is the division head | Manage their department's people, projects, and deliverables |
| **Lead** | PMs and project tech leads | Manage their own projects |
| **Officer** | Everyone else in LSCS Core | See the organization and projects, and update their own work |
| **Admin** | Maintainers | Manage settings and integrations |

Everyone signs in with their DLSU Google account. LSCS Core decides who can use the dashboard and with which role, so access changes when a position changes. Someone removed from Core loses access within minutes.

## Shared building blocks

**The dashboard shows what's happening now. `lscs-docs` holds what people need to know.** Projects, deadlines, owners, and pings are in the dashboard. Existing products, manuals, and handoffs are in `lscs-docs`.

The features share the same few records:

| Record | What it is | Where it comes from |
|---|---|---|
| **Person** | Name, position, committee, division | LSCS Core |
| **Project** | Name, stage, lead, team, links | Dashboard |
| **Responsibility** | Something a position is expected to handle, such as "reviews backend pull requests" | Dashboard |
| **Deliverable** | A result with one owner, one head, and a due date | Dashboard, linked to a GitHub issue if there is one |
| **Evidence** | An issue, pull request, or deployment that shows work on a deliverable | GitHub |
| **Decision** | What was decided, why, by whom, and when | Dashboard |

**Everything belongs to an officer year,** such as the 41st LSCS, because officers change every year. Positions, teams, active projects, and responsibilities are set for one year. Projects and decisions carry over to the next.

**Each piece of information is edited in one place.** Dates, blockers, and decisions are set in the dashboard. Code and pull requests stay in GitHub. Work that isn't on GitHub, such as events or design, uses the same deliverables without a GitHub link, so every department can take part.

---

## Feature specs

### 1. Executive Dashboard

**Purpose:** show leaders the state of the organization and what needs their attention.

**Story:** As an executive, I want to see what needs a decision across all departments, so that I can act without asking everyone for updates.

**Shows**
- **Needs attention:** deliverables that are late, blocked, at risk, or missing an owner or date
- **Active projects:** stage, lead, next deliverable, and its date
- **Health by department:** on track, needs attention, or no recent updates
- **Key numbers** from feature 9
- **Pending decisions:** late work still waiting for a head

**Done when**
- [ ] Each deliverable appears once, under its most serious problem.
- [ ] Every number and status opens the items behind it.
- [ ] Department health follows a written rule that users can read on the page.
- [ ] Heads see the same page, limited to their department by default.
- [ ] It says so clearly when nothing needs attention.
- [ ] It can be read on a phone.

**Needs:** 5, 7

### 2. Interactive Organizational Explorer

**Purpose:** let officers see how LSCS is structured and who holds each position.

**Story:** As an officer, I want to explore the org chart, so that I know who to approach about something.

**Shows**
- A chart of divisions, committees, and positions that expands and collapses
- Who holds each position, who they report to, and vacant positions
- Search by name, position, committee, or responsibility

**Done when**
- [ ] The chart is built from Core's divisions, committees, and heads. Nobody redraws it by hand.
- [ ] Selecting a person opens their profile.
- [ ] A vacant position shows as vacant, not hidden.
- [ ] Searching "backend reviews" finds the person responsible for it.
- [ ] On a phone or with a keyboard, the same information works as a list.

**Needs:** LSCS Core. Core records committee and division heads, but not other reporting lines, so those are added in the dashboard.

### 3. Officer Profiles & Responsibility Mapping

**Purpose:** make each officer's role and commitments clear to them and to everyone who works with them.

**Story:** As a head, I want to see what each officer is responsible for, so that I can spot gaps and overload before assigning more work.

**Shows**
- Position, committee, and who they report to
- Responsibilities that come with the position
- Current projects, deliverables, and due dates
- Collaborators, taken from shared projects

**Done when**
- [ ] Responsibilities belong to the position, so a new officer gets them automatically.
- [ ] A responsibility with nobody holding it is listed for the head.
- [ ] Officers see each other's responsibilities and projects. Only the officer, their heads and leads, and executives see late items.
- [ ] No contact numbers, student IDs, scores, or rankings appear.

**Needs:** 2, 5

### 4. Interactive Onboarding System

**Purpose:** help new officers become useful quickly.

**Story:** As a new officer, I want a guided checklist for my position, so that I know what to read, who to meet, and what to do first.

**Includes**
- A checklist per position: about LSCS, your responsibilities, your projects, how we work, tools, and documents
- Accounts and access to request, with who grants each one
- A first small task, chosen by their head
- Progress the officer and their head can both see

**Done when**
- [ ] Checklists open for all new officers at the start of an officer year, and for one person when they join or change position mid-year.
- [ ] Heads can edit their positions' checklists without a developer.
- [ ] Someone who changes position only gets the steps that are new to them.
- [ ] A step not finished after two weeks is flagged to the head.
- [ ] Each step can be marked "unclear", which notifies the person who maintains it.

**Needs:** 3, and the `lscs-docs` site

### 5. Project Management Dashboard

**Purpose:** track every project's deliverables, deadlines, and progress across departments.

**Story:** As a project lead, I want every deliverable to have an owner and a date, so that nothing drifts without anyone noticing.

**Shows**
- **All projects:** stage, department, lead, next deliverable, and last update
- **One project:** deliverables by date, milestones, team, GitHub issues, reviews waiting, live site, what works, and what's missing
- **Sprints, for projects that use them:** the current sprint, its issues by status and assignee, and what earlier sprints missed. A Sprints page shows this for every project

**Project limit:** the tech division has at most **3 active projects** at a time, one team each. The other 2 teams handle other work, such as supporting live systems, reviews, and training.

A project is always in one stage: proposed, active, paused, live, or stopped. Only active projects count toward the limit.

**Each deliverable has:** an owner, a head, an original date, a current date, a status, a blocker, and a linked GitHub issue if there is one.

**Rules**
- Nothing starts without an owner and a date.
- A date only moves before it passes, with a reason. After the second move, cut the scope or get help.
- Owners update by Friday night. No update means at risk.
- When something is late, the head chooses within 24 hours: help, cut scope, move the date, or reassign.

**Done when**
- [ ] A fourth project can't become active until another one goes live, pauses, or stops.
- [ ] Every active project has one team and one lead.
- [ ] All 5 teams are shown, including what the 2 teams without a project are working on.
- [ ] Pausing or stopping a project requires a reason and keeps its history.
- [ ] A deliverable without an owner or date shows as "not ready", never as on track.
- [ ] The original date can't be changed. The dashboard counts every move and keeps the reason.
- [ ] A deliverable is late from the day after its due date, in Manila time.
- [ ] Software counts as done when it's validated and live. A merged pull request alone isn't enough.
- [ ] Marking something blocked requires a reason and notifies the head.
- [ ] Updating a deliverable takes less than a minute on a phone.
- [ ] There is no "percent complete". The page lists what works and what doesn't.
- [ ] Sprints come from GitHub: the Iteration field on a project's board, or a milestone with "Sprint" in its name. They can't be edited in the dashboard.
- [ ] Moving an issue to another sprint never changes its deliverable's due date.
- [ ] An issue still open the day after its sprint ends counts as **missed**. It stays missed after it's moved to the next sprint or finished late.
- [ ] An issue taken out before the end is shown as taken out, not missed.
- [ ] Moving a sprint's end date shows what it was before.
- [ ] A sprint without an end date says that nothing in it can be judged.
- [ ] Open issues that aren't in any sprint are counted as the backlog.
- [ ] Everyone can see what was missed. Only the assignee, the project's lead, heads, and the division head see whose it was.
- [ ] An active project that has used sprints gets a warning when none is running and none is planned. There's no warning in exam mode.
- [ ] A project without sprints says "This project doesn't use sprints", not a warning.

**Needs:** LSCS Core, and 7 for sprints

### 6. Responsibility-to-Data Mapping

**Purpose:** connect what people are responsible for with the work that shows it's happening.

**Story:** As a head, I want to see the evidence behind a responsibility, so that updates are based on real work and not only on what people say.

**How it works**
- A deliverable links to one or more GitHub issues. Pull requests that mention those issues are added automatically.
- A responsibility can link to a measure. "Reviews backend pull requests" could show reviews waiting and how long they've waited.
- Work outside GitHub links to a document, design, or file instead.

**Done when**
- [ ] Opening a deliverable shows its issues, pull requests, and deployments in one place.
- [ ] Active work that isn't linked to any deliverable is listed for the lead.
- [ ] A deliverable marked on track with no linked activity for 7 days is flagged as a question, not a failure.
- [ ] Non-GitHub evidence counts the same as GitHub evidence.
- [ ] Commit counts and lines of code are never shown per person.

**Needs:** 3, 5, 7

### 7. GitHub Integration & Synchronization

**Purpose:** keep the dashboard current without anyone copying updates from GitHub.

**Story:** As a developer, I want my GitHub work to update the dashboard by itself, so that I don't report the same thing twice.

**Syncs:** issues, assignees, pull requests, reviews, releases, automated check results, and deployments from selected `dlsu-lscs` repos, plus sprints from their GitHub project boards.

**Done when**
- [ ] Changes in GitHub appear within 5 minutes through webhooks.
- [ ] An hourly check through the API catches anything a webhook missed.
- [ ] Open stories on GitHub that aren't in the dashboard are listed on their project. A lead adds each one with an owner and a date. They're never added automatically.
- [ ] Each webhook is verified as coming from GitHub, and receiving one twice changes nothing.
- [ ] Access is read-only and belongs to an LSCS GitHub App, not one person's account.
- [ ] Every page shows when it last synced. After 3 hours without a sync, it warns users and notifies admins.
- [ ] If GitHub is down, the last good data stays up and no alerts are sent from old data.
- [ ] GitHub accounts are matched to people in Core. Unmatched accounts are listed for an admin.

**Needs:** approval from a GitHub organization owner, including read access to the organization's project boards for sprints. Most repos don't record deployments in GitHub, so the deployment step in their workflows has to report them.

### 8. Organizational Activity Feed

**Purpose:** show what's happening across LSCS, and tell the right people when they need to act.

**Story:** As an officer, I want to see recent progress and get pinged only when something needs me, so that I stay informed without a meeting.

**The feed** lists completed deliverables, merged pull requests, project updates, deployments, decisions, and new officers, newest first. Filter it by department, project, or type.

**Notifications** also go to Discord:

| When | Who gets pinged |
|---|---|
| 3 days before a due date | Owner |
| Marked blocked | Head |
| Due date passed | Owner and head |
| Late for 24 hours with no decision | Executive for that division |
| Pull request waiting 48 hours for review | Reviewer and backup |
| Friday, 6 PM, with no update that week | Owner |

**Done when**
- [ ] Similar events are grouped, such as "6 pull requests merged in Pana".
- [ ] Bot activity is hidden by default.
- [ ] Late and blocked notices never appear in the public feed, only to the people involved.
- [ ] Each problem is pinged once. Alerts for the same person are combined.
- [ ] Nothing is sent to Discord between 9 PM and 8 AM.
- [ ] The division head can turn on exam mode for set dates. It pauses all pings, and overdue work isn't counted as a miss.
- [ ] If someone's Discord account isn't known, their head is pinged instead.

**Needs:** 5, 7, private Discord channels

### 9. Performance Analytics & KPI Tracking

**Purpose:** show whether projects and teams deliver, and whether that's improving.

**Story:** As a head, I want to see how my team's delivery changes over time, so that I can plan realistic commitments.

**Measures, by project, team, and term**

| Measure | How it's counted |
|---|---|
| On-time delivery | Deliverables done by their *original* date |
| Milestone completion | Milestones finished vs. planned |
| Date changes | Average number of moves per deliverable |
| Delivered vs. committed | Story points of finished stories vs. planned stories |
| Review speed | Median time to a first review |
| Responsibility coverage | Responsibilities with someone holding them |

**Done when**
- [ ] Every measure explains how it's counted and opens the data behind it.
- [ ] Nothing is shown for a group with fewer than 5 deliverables, because the numbers would mislead.
- [ ] No page compares, scores, or ranks individual people.
- [ ] Teams aren't compared by story points, since each team estimates differently.
- [ ] Numbers from a finished term don't change afterward.

**Needs:** 5, 7, and at least one term of data

### 10. AI-Powered Organizational Intelligence

**Purpose:** point out problems a busy leader might miss.

**Story:** As an executive, I want to know which projects are quietly stalling and why, so that I can step in early.

**How it works**
1. **Rules find the problem.** For example: no activity for 7 days, one reviewer holding most waiting reviews, or one person owning far more deliverables than the rest of the team.
2. **AI explains it** in plain language and suggests a next step.

**Done when**
- [ ] Every insight links to the data it's based on.
- [ ] Insights are suggestions. AI never changes data, assigns work, or contacts anyone.
- [ ] Users can dismiss an insight as wrong, and it doesn't come back for the same data.
- [ ] Workload insights are only visible to that person's head and executives.
- [ ] Names, emails, IDs, and secrets are removed before anything is sent to AI.
- [ ] Only services on the LSCS approved AI list are used. The free Gemini API isn't on it; Gemini with billing is.
- [ ] If the AI service is down, the rule-based findings still appear.

**Needs:** 6, 9, and a few months of data

### 11. Automated Reporting & Executive Summaries

**Purpose:** replace reports that someone has to compile by hand.

**Story:** As an executive, I want a short weekly summary, so that I know where things stand without calling a meeting.

| Report | When | Contains |
|---|---|---|
| **Weekly summary** | Saturday, 9 AM, on Discord | Late, blocked, at risk, due soon, and finished that week |
| **Monthly report** | First day of the month | Progress by department, decisions made, and problems that keep repeating |
| **Term report** | End of term | Planned vs. delivered, feature 9 measures, and unfinished work for the next term |

**Done when**
- [ ] Problems that need action come first.
- [ ] Every item links to its page in the dashboard.
- [ ] Heads can add a comment before a monthly or term report is shared.
- [ ] Reports are kept and don't change after they're sent.
- [ ] Reports can be downloaded as a PDF.
- [ ] The weekly summary is sent even when everything is fine.

**Needs:** 5, 8, and feature 9 for the term report

### 12. Knowledge Base & Documentation Management

**Lives in `lscs-docs`,** which holds existing products, manuals, SOPs, and guides. It gets its own spec there.

**In the dashboard**
- [ ] Every page has a link to `lscs-docs`.
- [ ] Each project links to its product page in `lscs-docs`, or shows that it has none.
- [ ] The dashboard never keeps its own copy of a document.

**Needs:** the `lscs-docs` site

### 13. People Development & Mentorship Tracking

**Purpose:** help members grow and prepare the next set of leaders.

**Story:** As a member, I want clear goals and regular feedback from a mentor, so that I know how I'm growing and what I could take on next.

**Includes**
- Mentor and mentee pairs, with check-in dates
- Learning goals the member sets with their mentor
- Skills the member wants to learn or can teach
- Interest in future leadership roles, shared only by choice
- For heads: positions with no likely successor

**Done when**
- [ ] A member can see everything recorded about them.
- [ ] Feedback is visible only to the member and their mentor, unless the member shares it.
- [ ] Heads and executives see whether check-ins happen, not what was said.
- [ ] Taking part is optional, and a member can have their notes deleted.
- [ ] Nothing here feeds into features 9 or 10.
- [ ] Notes are deleted when the member leaves LSCS, unless they ask to keep them.

**Needs:** 3, and a privacy review before launch

### 14. Institutional Memory & Handover System

**Lives in `lscs-docs`,** which holds handoff documents, project histories, and lasting decisions. It gets its own spec there.

**In the dashboard**
- [ ] Each project links to its handoff document in `lscs-docs`, or shows that it has none.
- [ ] A lead can copy a project's summary (deliverables, dates, and decisions) to paste into its handoff document.
- [ ] Past officer years stay viewable, including who held each position. Core only keeps current positions.

**Needs:** 5, and the `lscs-docs` site

### 15. Multi-Platform Integration Layer

**Purpose:** connect LSCS's tools through one shared system instead of building each connection from scratch.

**Story:** As a maintainer, I want every integration to work the same way, so that I can add or fix one without breaking the others.

| Tool | Used for |
|---|---|
| **LSCS Core** | People, positions, committees |
| **GitHub** | Issues, pull requests, deployments |
| **Discord** | Notifications and summaries |
| **Google Drive** | Linking files as evidence for work that isn't on GitHub |
| **Google Calendar** | Events, deadlines, and exam weeks |

**Done when**
- [ ] Each integration can be turned off without breaking the rest of the dashboard.
- [ ] One admin page shows each integration's status, last sync, and errors.
- [ ] Every account and key belongs to LSCS, has a named owner role, and shows when it expires.
- [ ] Each integration asks for the least access it needs, and is read-only unless it has to write.
- [ ] Deadlines can appear in Google Calendar, but are only edited in the dashboard.
- [ ] A setup and recovery guide exists for each integration.

**Needs:** nothing, but it grows with each tool added

### 16. Commitments & Follow-ups *(added December 21)*

**Purpose:** keep being considerate from turning into no consequences, and treat everyone the same way.

**Story:** As a division head, I want missed commitments followed up the same way every time, so that accountability doesn't depend on how strict I feel that day.

**Commitments**
- Members accept a deliverable and its date, or say they can't. Nothing is assigned silently.
- They can ask for more time before the due date. Each person gets 2 extensions per term.
- Emergencies don't count toward the limit. The dashboard records only "emergency", never the details.

**A silent miss** is a due date that passes with no update, blocker, or request for more time.

| Silent misses in a term | Step it opens | Who handles it |
|---|---|---|
| 1 | Private check-in: stuck, busy, or not interested? | Lead |
| 2 | Talk with the member, and a smaller commitment | Head |
| 3 | Work is reassigned, and their role is reviewed | Division head |

**Done when**
- [ ] Each step opens by itself, with a draft message the handler can edit before sending.
- [ ] The handler records the outcome within 3 days, or the division head is pinged.
- [ ] Skipping a step requires a written reason, including for the division head.
- [ ] A miss doesn't count if the member marked it blocked beforehand, was waiting over 48 hours for a review, or exam mode was on.
- [ ] Members see their full record, including commitments they kept, and can add their side or dispute a miss.
- [ ] Only the member, their lead and head, and the division head can see it.
- [ ] The dashboard never applies a penalty by itself. A person decides and records it.
- [ ] Misses reset each term, and records are deleted at the end of the officer year.
- [ ] Records are never used in features 9, 10, or 11, or in handoffs.

**Needs:** 3 (basic profile), 5, 8

---

## Build order

Features 12 and 14 are built in `lscs-docs`, and the dashboard links to them. This order puts each one after the features it depends on:

| Release | Features | What LSCS gets |
|---|---|---|
| **1. Accountability** | 5, 16, 7, 8 (pings), 1, 11 (weekly summary) | Every deliverable has an owner and a date, and leaders know when it slips |
| **2. People** | 2, 3, 6, 8 (activity feed) | Everyone can see who is responsible for what, with evidence |
| **3. Continuity** | 15 (Drive and Calendar), 4, and links to `lscs-docs` (12, 14) | New officers can get started quickly |
| **4. Growth and insight** | 9, 11 (monthly and term reports), 10, 13 | Trends, early warnings, and member development |

The Core, GitHub, and Discord parts of feature 15 are built in release 1.

**Each release should be used for real before the next one starts.** Fifteen features at once would repeat last term. Analytics and AI come last because they need data that doesn't exist yet.

**Technology:** see [TECH_SPEC.md](TECH_SPEC.md).

**Main risks**

| Risk | What we do about it |
|---|---|
| Heads don't act on alerts | The 24-hour escalation, and agreeing on the rules at kickoff |
| Core's member data is out of date | Check it before release 1 |
| Access to Core breaks when the API key's creator changes position | Settle who holds the key with the Core maintainer first |
| Other departments find it too technical | Test release 1 with one non-tech head before release 2 |
| Nobody maintains it after turnover | Name an owner role before release 1 ships |

## Measuring success

| When | What we check | Target |
|---|---|---|
| 2 weeks after release 1 | Active deliverables with an owner and a date | 100% |
| 4 weeks after | Owners who update by Friday | 80% |
| 6 weeks after | Heads who open the dashboard each week | 75% |
| 6 weeks after | Late deliverables decided within 24 hours | 80% |
| End of the first term | Reviewed pull requests with a first review within 48 hours | 85%, up from 58% |
| End of the first term | Deliverables done by their original date | 70% |
| First turnover | Active projects linked to a handoff document in `lscs-docs` | 100% |

Only review speed has an earlier number to compare with. The other targets are starting guesses to adjust after the first term.

## Open questions

**Needed before release 1**

| Question | Who answers |
|---|---|
| Which 3 projects are active first, and which team has each? | Division lead |
| What do the other 2 teams work on, and do teams rotate? | Division lead |
| Which team builds the dashboard, and does it count as one of the 3 projects? | Division lead |
| When does next term start and end, and when are exams? | Division lead |
| Do the heads agree to the deliverable rules and the 24-hour decision? | Heads |
| Who can approve the GitHub App and Discord webhooks? | Org owners |
| Is Core's list of members and positions current? | Core maintainer |
| Which active projects use sprints, and do their GitHub boards have an Iteration field? | Project leads |
| What can a role review lead to, and do LSCS's rules already cover it? | Division lead, Executives |

**Needed later**

| Question | Who answers | Before |
|---|---|---|
| Which responsibilities belong to each position? | Heads | Release 2 |
| Who pays for the AI service and holds its account? | Executives | Release 4 |
| Who does the privacy review for mentorship tracking? | Executives | Release 4 |
