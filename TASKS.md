# Roadmap and tasks

What to do to get the LSCS Tech Dashboard built and used. Work from top to bottom. Tick a task when its "Done when" is true.

**Last updated:** December 21, 2026
**Now working on:** Prepare, and connecting Release 1. The code is built and tested with made-up data, but nobody uses it yet, so its tasks aren't ticked.
**Feature details:** [SPEC.md](SPEC.md). The number after a task, such as (#5), is the feature it belongs to.

## At a glance

| Stage | What LSCS gets | Features | Length | Status |
|---|---|---|---|---|
| **Now: Prepare** | Agreed rules, chosen projects, and a team | - | Before the cycle starts | Not started |
| **Next: Release 1, Accountability** | Every deliverable has an owner and a date, and leaders know when it slips | 5, 16, 7, 8, 1, 11 | One 6-week cycle | Not started |
| **Later: Release 2, People** | Everyone can see who is responsible for what | 2, 3, 6 | One cycle | Not started |
| **Later: Release 3, Continuity** | New officers can get started quickly | 15, 4, and links to `lscs-docs` (12, 14) | One or two cycles | Not started |
| **Later: Release 4, Growth and insight** | Trends, early warnings, and member development | 9, 11, 10, 13 | One or two cycles | Not started |

**This is at least four cycles, or 24 weeks of work, without counting exams and breaks.** It won't fit in one term. Release 1 is the only one to promise now. The lengths of later releases are rough guesses.

**Officers change every year.** Existing products, manuals, and handoffs live in `lscs-docs`, which is its own project with its own roadmap. The dashboard only links to them.

---

## Now: Prepare

The Release 1 code was built early. It still can't launch until every task here is done.

### Decide

- [ ] **Read all 16 feature specs.** *Division lead.*
  - Done when: each one is marked as fine, change, or drop.
- [x] **Choose the active projects.** *Division lead.* Decided December 22: CCS Vault, CheckRepublic, Align, MLS, and Pana's second version. The limit was raised from 3 to 5 for this term, so every team has a project. ArcherBytes is paused.
  - Done when: each has one team and one lead, and the others are marked paused, live, or stopped.
- [x] **Decide what teams without a project do.** *Division lead.* Not needed this term: all 5 teams have a project.
  - Done when: both teams know their job and how long they have it.
- [ ] **Decide what happens to unfinished projects at the end of a cycle.** *Division lead.* Suggested: they stop unless you choose them again.
  - Done when: the rule is in `SPEC.md`.
- [ ] **Set the cycle dates.** *Division lead.* Avoid exam weeks.
  - Done when: the start, end, and week 2, 4, and 6 checkpoints are on the calendar.

### Agree

- [ ] **Talk to the teams whose projects are pausing.** *Division lead.* In person or on a call, before announcing anything.
  - Done when: each team knows why, and when the project will be reconsidered.
- [ ] **Get the heads to agree to the rules.** *Division lead.* Owners, dates, weekly updates, and deciding on late work within 24 hours.
  - Done when: every tech head has said yes.
- [ ] **Name an owner role for the dashboard.** *Division lead.*
  - Done when: it's clear who maintains it after the current officers leave, and at least two people on the dashboard team expect to stay next year.

- [ ] **Agree on the follow-up steps (#16).** *Division lead and heads.* Check what LSCS's own rules allow first.
  - Done when: members have been told the steps before anyone is held to them.

### Clear the way

- [ ] **Check the member list in LSCS Core.** *Core maintainer.*
  - Done when: all 30 or so tech members are listed with the right position and committee.
- [ ] **Settle who holds the dashboard's access to Core.** *Core maintainer.*
  - Done when: access won't break when one person changes position.
- [ ] **Get approval for GitHub and Discord access.** *Org owners.* A read-only GitHub App that can also read project boards, and private Discord channels, all owned by LSCS.
  - Done when: both are approved in writing.
- [ ] **Check which projects use sprints.** *Project leads.*
  - So far: CCS Vault has a "Sprint 1" milestone with no end date, so nothing in it can count as missed.
  - Done when: each active project's sprints have end dates on GitHub, or the project has said it doesn't use sprints.
- [ ] **Agree on the technical specs.** *Dashboard team.* The draft is in [TECH_SPEC.md](TECH_SPEC.md).
  - Done when: the data, sign-in, sync, and hosting decisions are written down.

### Start the habit without the app

- [ ] **Put the active projects' deliverables in a shared sheet.** *Project leads.* About four each, with one owner and one date.
  - Done when: nothing on the list is missing an owner or a date.

The accountability rules start here. If nobody updates the sheet, the dashboard won't fix that, and it's better to find out before building it.

---

## Next: Release 1, Accountability

One team, six weeks. The end date doesn't move. If time runs short, cut scope.

### First: check and connect what's built

- [ ] **Review the code.** *Tech Lead, plus a Senior Backend Engineer for sign-in, permissions, and follow-ups.*
  - Done when: both have approved it, and the team can explain how it works.
- [ ] **Design the main pages.** *Product Designer.* Home, deliverable, and Me. The current look is only a placeholder.
  - Done when: the pages match an approved design on a phone.
- [ ] **Connect the real services on staging.** *Senior DevSecOps.* Google sign-in, LSCS Core, the GitHub App, and the Discord bot.
  - Done when: each one works on staging with a real account.
- [ ] **Set up backups.** *Senior DevSecOps.*
  - Done when: one has been restored successfully.

### By week 2: the dashboard team uses it

- [ ] **Sign-in with a DLSU account.**
  - Done when: a tech member can get in, and someone outside LSCS can't.
- [ ] **Projects and deliverables (#5).**
  - Done when: the shared sheet is replaced, and the project limit works.
- [ ] **Weekly update (#5).**
  - Done when: an owner can update a deliverable on a phone in under a minute.
- [ ] **Accepting commitments and asking for more time (#16).**
  - Done when: nothing can be assigned without the member accepting it.

### By week 4: all active projects use it

- [ ] **GitHub sync (#7).**
  - Done when: linked issues and waiting reviews show up without anyone copying them.
- [ ] **Sprint view (#5).** Built, and tested with CCS Vault's real milestone. Project boards haven't been tried yet, because reading them needs permission.
  - Done when: a project's board shows up with the right issues, and a real sprint has ended with its misses listed.
- [ ] **Discord pings (#8).** Built, but turned off until after the first deployment.
  - Done when: due soon, blocked, late, no update, and waiting reviews each reach the right person once.
- [ ] **Exam mode (#8).**
  - Done when: pings can be paused for the whole division.
- [ ] **Saturday summary (#11).**
  - Done when: heads get it on Discord two weeks in a row without anyone sending it by hand.

### By week 6: the heads rely on it

- [ ] **Follow-up steps (#16).**
  - Done when: a silent miss opens the right step, and the member can see it and respond.
- [ ] **Executive Dashboard (#1).**
  - Done when: a head can see everything that needs a decision on one page.
- [ ] **Save this year's officers (#14).** Core only keeps current positions, so this record is lost at turnover unless it's saved first.
  - Done when: the 41st LSCS officers and their positions are stored.
- [ ] **Fix what users report.**
  - Done when: nothing reported is stopping someone from using it.
- [ ] **Guide to running the dashboard,** kept in `lscs-docs`.
  - Done when: someone outside the team can run and update the dashboard using only the guide.

**Moved to Release 2 to make room for #16:** the activity feed list (#8).

**Cut first if time runs short:** deployment tracking, then department health on the Executive Dashboard.
**Never cut:** owners and dates, pings, or the Saturday summary.

### Check before starting Release 2

- [ ] 100% of active deliverables have an owner and a date.
- [ ] At least 80% of owners update by Friday.
- [ ] At least 75% of heads open the dashboard each week.
- [ ] At least 80% of late deliverables get a decision within 24 hours.

If these fail, spend the next cycle fixing Release 1 instead of adding features.

---

## Later: Release 2, People

- [ ] **Write the responsibilities for heads and leads.** *Heads.* Needed before profiles are useful.
- [ ] **Officer profiles (#3).**
- [ ] **Org explorer (#2).**
- [ ] **Activity feed (#8).**
- [ ] **Responsibility-to-data links (#6).**
- [ ] **Try it with one non-tech department.** Do this before opening it to everyone.

## Later: Release 3, Continuity

Depends on the `lscs-docs` site being live. The dashboard links to it instead of copying it.

- [ ] **Links to product pages (#12) and handoff documents (#14) in `lscs-docs`.**
- [ ] **Google Drive and Calendar connections (#15).**
- [ ] **Onboarding (#4).** Test it as a checklist document first.

## Later: Release 4, Growth and insight

Needs at least one full term of data. The next officers may be the ones who build most of this.

- [ ] **Project and team measures (#9).**
- [ ] **Monthly and term reports (#11).**
- [ ] **AI insights (#10).** Decide who pays for the service and holds its account first.
- [ ] **Mentorship (#13).** Only if a mentorship program is already running, and after a privacy review.

---

## Risks

| Risk | Status | What we do |
|---|---|---|
| Decisions in "Prepare" keep getting pushed back | **Watch now** | Give Prepare its own end date, before the cycle starts |
| Heads don't act on late work | Watch | Get their agreement first, then ping the division lead after 24 hours |
| Core's member list is wrong or access breaks | Unknown | Two checks in Prepare |
| GitHub or Discord approval takes too long | Unknown | Ask early. Release 1 can start without them until week 2 |
| The dashboard takes people away from student projects | Watch | It isn't one of this term's 5 projects. Decide who maintains it |
| Nobody maintains it after turnover | Watch | Name the owner role before building |

## Changing this roadmap

- To add something, say what comes off.
- Move work to a later release instead of moving a cycle's end date.
- Review the order at the end of each cycle, not every week.
