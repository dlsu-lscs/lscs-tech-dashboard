# LSCS Tech Dashboard: feature specs

**Status:** features 1, 5, 7, 8, 11 and 16 are built, and not in real use yet
**Last updated:** January 1, 2027

Helps the division head make sure that all 5 development teams keep delivering software, and find out within days when one doesn't.

**Contents:** [Problem](#problem) · [Goals](#goals) · [Who uses it](#who-uses-it) · [How work moves](#how-work-moves) · [Features](#features) · [Moved, parked and later](#moved-parked-and-later) · [Success](#measuring-success) · [Open questions](#open-questions)

## Problem

Last term, deadlines weren't set, sprints never started, and feedback reached the division head slowly. Academics was the usual reason. Nobody noticed that it was a pattern across teams until late in the term.

In the 10 active project repos, from September 1 to December 21, 2026:

- 0 of 209 issues had a due date through a milestone. Dates kept only on GitHub project boards aren't counted.
- 71 of 209 issues (34%) had someone assigned.
- 29 of 50 reviewed pull requests (58%) got a first review within 48 hours.
- 29 of 90 pull requests (32%) were merged with no formal review.

**Who it's for:** the tech division, about 30 people in 5 development teams.

## Goals

1. Every team delivers something each sprint.
2. Every deliverable has one owner and one date.
3. Silence is noticed within days, not at the end of the term.
4. The team's own lead acts first. Problems move up only when they aren't settled.
5. Nobody reports the same thing twice. Work on GitHub updates the dashboard.

**What it won't do**

- **Rank or score individual people.** Alarms and measures are about projects and teams. Follow-ups (feature 16) are private and never become a score.
- **Replace GitHub, LSCS Core, or `lscs-docs`.** Code, stories and sprints stay in GitHub. Who holds which position stays in Core.
- **Explain things.** The dashboard manages work. `lscs-docs` informs officers and holds manuals, onboarding guides and handoffs.
- **Store contact numbers, student IDs, or personal reasons.**

## Who uses it

| Role | Who | Can do |
|---|---|---|
| **Division head** | EVP for Technology | See everything, choose teams and stages, and act when nobody else has |
| **Head** | VPs and Deputy VPs of the Technology committees | See every team, and step in on the projects they're named for |
| **Project Manager** | Named for each project | Plan the sprint, check finished stories, confirm what shipped, and decide on late work |
| **Tech Lead** | Named for each project. Can be the same person | Clear blockers and stuck reviews, and everything the Project Manager can do |
| **Member** | Everyone else in the division | See projects, accept work, and update their own |
| **Admin** | Maintainers | Manage teams, linked accounts and integrations |

Everyone signs in with their DLSU Google account. LSCS Core decides who can use the dashboard and who is a division head, head or admin. The dashboard only adds who does what on each project, for one officer year at a time.

## How work moves

1. **Plan.** Every team plans in the same two-week sprint, on one GitHub board. At least one story per team, by the end of the second day.
2. **Commit.** A lead adds the story as a deliverable, with one owner and one date. The date starts as the sprint's last day. The owner accepts it or says they can't.
3. **Work.** Pull requests that close the story or its sub-issues count as the weekly update.
4. **Check.** The Project Manager tries it and closes the story on GitHub. That marks it as done. Any other way of closing it, such as a merged pull request, only makes it **ready to check**.
5. **Ship.** After a merge to `main`, the dashboard asks the Project Manager or Tech Lead whether it's live, and where.
6. **Launch.** Every project that isn't live has a launch date.

**What counts as delivered each sprint**

| Project | Owes |
|---|---|
| Not launched yet | At least one story finished and checked |
| Live | At least one thing shipped |

**Three rules that keep dates honest**

- Moving a story to a later sprint doesn't move its due date.
- Assigning someone else on GitHub doesn't transfer accepted work. The dashboard shows the mismatch, and the lead decides.
- Reopening a story reopens its deliverable.

### Who acts first

| Problem | First | After 2 days | After 4 days |
|---|---|---|---|
| Late work with no decision, or finished work nobody checked | Project Manager | The project's head | Division head |
| Nothing planned, a quiet week, or nothing delivered | Project Manager | The project's head | Division head |
| Blocked work, or a stuck review | Tech Lead | The project's head | Division head |

- The division head can see every problem from the first day, but is only pinged when it's their turn.
- Nobody decides about their own late work, except the division head. Their turn goes to the next person.

---

## Features

### 1. Teams page

**Story:** As the division head, I want to see all 5 teams on one page, so that I notice a struggling team within days.

**One card for each active project shows** its alarms, the stories in the running sprint, what's stuck, when it last shipped, merges waiting to be confirmed, and its launch date. Below the cards is everything that needs attention.

| Alarm | When |
|---|---|
| **No plan** | Nothing from the project is in the shared sprint after its second day |
| **Quiet** | No activity on GitHub or in the dashboard for 7 days. Bots don't count |
| **Nothing delivered** | A sprint ended, and the project hasn't delivered anything since it started |
| **Stuck reviews** | Pull requests waited over 48 hours for a first review |

**Done when**
- [ ] Each alarm says what's wrong, since when, and who acts next.
- [ ] Fixing the problem clears the alarm. Nobody has to dismiss it.
- [ ] No alarm is raised from GitHub data older than 3 hours.
- [ ] A project that just became active isn't blamed for an earlier sprint.
- [ ] Heads see every team. A Project Manager or Tech Lead sees their own.
- [ ] Each deliverable appears once, under its most serious problem.
- [ ] It can be read on a phone.

### 5. Projects, deliverables and sprints

**Story:** As a Project Manager, I want every deliverable to have an owner and a date, so that nothing drifts without anyone noticing.

**Project limit:** the division has at most **5 active projects** at a time, one team each. A project is always proposed, active, paused, live, or stopped.

**Rules**
- Nothing starts without an owner and a date.
- Owners give a sign of work by Friday night: an update, or activity on a pull request. Otherwise it's at risk.
- When something is late, the person whose turn it is chooses: help, cut scope, move the date, or reassign.
- The team sets a launch date once. After that only the project's head or the division head moves it, with a reason, and the first date stays visible.

**Done when**
- [ ] A project past the limit can't become active until another one goes live, pauses, or stops.
- [ ] Every active project has one team, a Project Manager, a Tech Lead and a head.
- [ ] A deliverable without an owner or date shows as "not ready", never as on track.
- [ ] The original date can't be changed. The dashboard counts every move and keeps the reason.
- [ ] A deliverable is late from the day after its due date, in Manila time.
- [ ] Marking something blocked requires a reason, here or with the `blocked` label on GitHub.
- [ ] One answer covers everything merged to `main` up to then. "Nothing new went live" is an answer too, and doesn't count as shipping.
- [ ] Shipping counts from when it was merged, so answering late doesn't look like shipping late.
- [ ] There is no "percent complete". The page lists what works and what doesn't.

**Sprints**
- [ ] They come from GitHub and can't be edited here: the shared board, a project's own board, or a milestone with "Sprint" in its name.
- [ ] An issue still open the day after its sprint ends counts as **missed**, even after it's moved or finished late.
- [ ] An issue taken out before the end is shown as taken out, not missed.
- [ ] Moving a sprint's end date shows what it was before.
- [ ] A sprint without an end date says that nothing in it can be judged.
- [ ] Everyone can see what was missed. Only the assignee, the project's leads, heads, and the division head see whose it was.

### 7. GitHub

**Story:** As a developer, I want my GitHub work to update the dashboard by itself, so that I don't report the same thing twice.

**Reads** issues and their sub-issues, assignees, labels, how each story was closed, pull requests, reviews, and sprint boards. It never writes to GitHub.

**Done when**
- [ ] Changes in GitHub appear within 5 minutes. An hourly check catches what was missed. Sprint boards are only read hourly, because GitHub doesn't send events about them to apps.
- [ ] A story that exists in two repos counts as one, and is finished when both are closed.
- [ ] A story closed as "not planned" or as a duplicate never counts as finished.
- [ ] Work finished in time and reopened later isn't a silent miss.
- [ ] Open stories that aren't in the dashboard are listed on their project. A lead adds each one. They're never added automatically.
- [ ] Each event is verified as coming from GitHub, and receiving one twice changes nothing.
- [ ] Access is read-only and belongs to an LSCS GitHub App, not one person's account.
- [ ] If GitHub is down, the last good data stays up, with a warning.

**Needs:** each Project Manager's GitHub account linked in the Admin page. Without it, closing a story only makes the work ready to check.

### 8. Pings

**Story:** As an officer, I want to be pinged only when something needs me.

| When | Who gets pinged |
|---|---|
| Offered work | The person it's offered to |
| 3 days before a due date | Owner |
| Friday, 6 PM, with no sign of work that week | Owner |
| Late | Owner, and whoever's turn it is to decide |
| Blocked, ready to check, or an alarm on the team | Whoever's turn it is to act |
| Pull request waiting 48 hours for review | Reviewers and the Tech Lead |

**Done when**
- [ ] Each problem is pinged once per person. Alerts for the same person are combined.
- [ ] Nothing is sent between 9 PM and 8 AM.
- [ ] **Exam mode only pauses pings.** Work that's due during exams is still due, and alarms still show.
- [ ] If someone's Discord account isn't known, their Project Manager is pinged instead.

**Status:** built, and off until the Discord bot is set up. No pings are prepared until then.

### 11. Saturday summary

**Posted on Discord every Saturday at 9 AM, team by team:** alarms, late, blocked, at risk, due soon, merges nobody confirmed, and launch dates that are late or missing. It's sent even when nothing is stuck, and not during exam mode.

### 16. Commitments and follow-ups

**Purpose:** treat everyone the same way. Officers signed up for a demanding commitment, so being busy is a reason to say something early, not a reason to go quiet.

**Commitments**
- Members accept a deliverable and its date, or say they can't. Nothing is assigned silently.
- They can ask for more time before the due date: up to 7 days, twice per term.
- Emergencies get up to 14 days and don't use those up. Only the word "emergency" is saved, never the details.
- **From the second emergency in a term,** the Project Manager checks in privately about their workload. It isn't a miss or a penalty, and nobody asks what happened.

**A silent miss** is a due date that passes when nothing was heard in the 3 days before it: no update, blocker, pull request activity, or request for more time.

| Silent misses in a term | Step it opens | Who handles it |
|---|---|---|
| 1 | Private check-in: stuck, busy, or not interested? | Project Manager |
| 2 | Talk with the member, and a smaller commitment | Head |
| 3 | Work is reassigned, and their role is reviewed | Division head |

**Done when**
- [ ] Each step opens by itself, with a draft message the handler can edit before sending.
- [ ] The handler records the outcome within 3 days, or the division head is pinged.
- [ ] Skipping a step requires a written reason, including from the division head.
- [ ] A miss doesn't count if the work was blocked beforehand or waited over 48 hours for a review. **Exams don't excuse one.**
- [ ] Members see their full record, including commitments they kept, and can add their side or dispute a miss.
- [ ] Only the member, their lead and head, and the division head can see it.
- [ ] The dashboard never applies a penalty by itself. A person decides and records it.
- [ ] Misses reset each term, and records are deleted at the end of the officer year.
- [ ] Records are never used in measures, AI, reports, or handoffs.

---

## Moved, parked and later

These numbers stay reserved, so older notes still make sense.

| # | Feature | What happened to it |
|---|---|---|
| 2, 3 | Org explorer, officer profiles and responsibilities | **Moved to LSCS Core,** which already knows who holds each position |
| 4, 12, 14 | Onboarding, knowledge base, handovers | **Moved to `lscs-docs`.** Each project here links to its product page and handoff document |
| 6 | Linking responsibilities to data | **Dropped.** Feature 7 covers the useful part, which is showing the work behind a deliverable |
| 9, 10 | Measures over time, and AI insights | **Parked** until there's a full term of real data |
| 13 | Mentorship | **Parked.** It needs a running program and a privacy review first |
| 15 | More integrations | **Only as needed.** Core and GitHub are built, and Discord is off |
| - | Outages, and proof of deployment without asking anyone | **Later.** Most repos don't report deployments to GitHub |

## Main risks

| Risk | What we do about it |
|---|---|
| Leads don't act on alarms | It moves up after 2 and 4 days, and everyone agrees to that at kickoff |
| Teams don't plan on the shared board | The "no plan" alarm, on day 3 of each sprint |
| Closing stories is left to automation | Turn off "Auto-close issue" on project boards. Only a Project Manager closing the story marks it as done |
| A repo that only has `main` asks for confirmation after every merge | One answer covers all of them. Adding a `dev` branch stops it |
| Nobody maintains it after turnover | Name an owner role |

## Measuring success

| When | What we check | Target |
|---|---|---|
| First shared sprint | Teams with a plan by day 2 | 5 of 5 |
| Every sprint after | Teams that delivered something | 5 of 5 |
| 2 weeks after launch | Active deliverables with an owner and a date | 100% |
| 6 weeks after | Problems settled before they reach the division head | 80% |
| End of the first term | Reviewed pull requests with a first review within 48 hours | 85%, up from 58% |
| End of the first term | Deliverables done by their original date | 70% |

Only review speed has an earlier number to compare with. The others are starting guesses to adjust after the first term.

## Open questions

| Question | Who answers |
|---|---|
| Who is the Project Manager, Tech Lead and head of each project? | Division head |
| When does the first shared sprint start, and when are exams? | Division head |
| Do the heads and leads agree to who acts first, and to exams not excusing a miss? | Heads |
| Who creates the shared sprint board and keeps its dates? | Division head |
| What can a role review lead to, and do LSCS's rules already cover it? | Division head |
| Who maintains the dashboard? It isn't one of the 5 projects | Division head |
