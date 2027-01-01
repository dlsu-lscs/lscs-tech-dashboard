# Roadmap and tasks

What to do to get the LSCS Tech Dashboard built and used. Work from top to bottom. Tick a task when its "Done when" is true.

**Last updated:** January 1, 2027
**Now working on:** Prepare, and connecting Release 1. The code is built and tested with made-up data, but nobody uses it yet, so its tasks aren't ticked.
**Feature details:** [SPEC.md](SPEC.md). The number after a task, such as (#5), is the feature it belongs to.

## At a glance

| Stage | What LSCS gets | Features | Status |
|---|---|---|---|
| **Now: Prepare** | Agreed rules, named leads, and one shared sprint | - | Started |
| **Next: Release 1, Accountability** | Every team delivers each sprint, and leaders know within days when one doesn't | 1, 5, 7, 8, 11, 16 | Built, not in use |
| **Later** | Only after a full term of real use | 9, 10, 13 | Parked |

The org chart, responsibilities, onboarding, manuals and handoffs moved to LSCS Core and `lscs-docs`. [SPEC.md](SPEC.md#moved-parked-and-later) says what went where.

**Officers change every year.** Existing products, manuals, and handoffs live in `lscs-docs`, which is its own project with its own roadmap. The dashboard only links to them.

---

## Now: Prepare

The Release 1 code was built early. It still can't launch until every task here is done.

### Decide

- [x] **Reassess the feature specs.** *Division lead.* Done January 1: the dashboard only manages work, and informing officers is for `lscs-docs`.
- [x] **Choose the active projects.** *Division lead.* Decided December 22: CCS Vault, CheckRepublic, Align, MLS, and Pana's second version. The limit was raised from 3 to 5 for this term, so every team has a project. ArcherBytes is paused.
  - Done when: each has one team and one lead, and the others are marked paused, live, or stopped.
- [x] **Decide what teams without a project do.** *Division lead.* Not needed this term: all 5 teams have a project.
  - Done when: both teams know their job and how long they have it.
- [ ] **Name each project's Project Manager, Tech Lead and head.** *Division lead.*
  - Done when: all three are set for every active project under **Manage** on its page.
- [ ] **Start one shared sprint.** *Division lead.* A GitHub project board for the whole division, with an Iteration field set to two weeks. Avoid starting one in an exam week.
  - Done when: its number is in `GITHUB_SPRINT_BOARD`, and every team has a story in the first sprint.
- [ ] **Set a launch date for every project that isn't live.** *Project Managers.*
  - Done when: no team card says "No launch date yet".

### Agree

- [ ] **Talk to the teams whose projects are pausing.** *Division lead.* In person or on a call, before announcing anything.
  - Done when: each team knows why, and when the project will be reconsidered.
- [ ] **Get the heads and leads to agree to the rules.** *Division lead.* Who acts first and for how long, what each project owes every sprint, and that exams pause pings but not deadlines.
  - Done when: every tech head, Project Manager and Tech Lead has said yes.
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
- [ ] **Turn off "Auto-close issue" on the project boards.** *Project Managers.* Moving a card to Done shouldn't close a story, because nobody has checked it.
  - Done when: only the Project Manager closes stories.
- [ ] **Link GitHub accounts.** *Admins.* Start with the Project Managers, since closing a story only counts as checked when it's theirs.
  - Done when: everyone in the division is linked in the Admin page.
- [ ] **Add what changed to the Code Contribution Manual.** *Division lead.* Sub-issues, who closes a story, the `blocked` label, and the shared sprint.
  - Done when: it's merged in `lscs-docs`.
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
- [ ] **Design the main pages.** *Product Designer.* Home with its team cards, project, deliverable, and Me. The current look is only a placeholder.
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
- [ ] **Shared sprint (#5).** Built, but never read from a real shared board, because there isn't one yet.
  - Done when: a real sprint has ended with its misses listed, and a team with no plan raised an alarm.
- [ ] **Stories update deliverables (#7).**
  - Done when: a Project Manager closes a real story and it shows as done, and one closed by a pull request shows as ready to check.
- [ ] **Confirming what shipped (#5).**
  - Done when: a real merge to `main` was confirmed with its link.
- [ ] **Discord pings (#8).** Built, but turned off until after the first deployment.
  - Done when: due soon, blocked, late, no update, and waiting reviews each reach the right person once.
- [ ] **Exam mode (#8).**
  - Done when: pings can be paused for the whole division, and overdue work still shows as late.
- [ ] **Saturday summary (#11).**
  - Done when: heads get it on Discord two weeks in a row without anyone sending it by hand.

### By week 6: the heads rely on it

- [ ] **Follow-up steps (#16).**
  - Done when: a silent miss opens the right step, and the member can see it and respond.
- [ ] **Teams page (#1).**
  - Done when: the division head learned about a real problem from an alarm before hearing it from someone.
- [ ] **Save this year's officers (#14).** Core only keeps current positions, so this record is lost at turnover unless it's saved first.
  - Done when: the 41st LSCS officers and their positions are stored.
- [ ] **Fix what users report.**
  - Done when: nothing reported is stopping someone from using it.
- [ ] **Guide to running the dashboard,** kept in `lscs-docs`.
  - Done when: someone outside the team can run and update the dashboard using only the guide.

**Never cut:** owners and dates, alarms, or the Saturday summary.

### Check before adding anything

- [ ] 100% of active deliverables have an owner and a date.
- [ ] At least 80% of owners update by Friday.
- [ ] Every team delivered something in each of the last two sprints.
- [ ] At least 80% of problems are settled before they reach the division head.

If these fail, fix Release 1 instead of adding features.

---

## Later

Parked until there's at least one full term of data. The next officers may be the ones who build these.

- [ ] **Project and team measures (#9).**
- [ ] **AI insights (#10).** Decide who pays for the service and holds its account first.
- [ ] **Mentorship (#13).** Only if a mentorship program is already running, and after a privacy review.
- [ ] **Outages and automatic proof of deployment.** Needs the deployment step in each repo's workflow to report to GitHub.

---

## Risks

| Risk | Status | What we do |
|---|---|---|
| Decisions in "Prepare" keep getting pushed back | **Watch now** | Give Prepare its own end date, before the cycle starts |
| Heads don't act on late work | Watch | Get their agreement first. It moves up after 2 and 4 days |
| Core's member list is wrong or access breaks | Unknown | Two checks in Prepare |
| GitHub or Discord approval takes too long | Unknown | Ask early. Release 1 can start without them until week 2 |
| The dashboard takes people away from student projects | Watch | It isn't one of this term's 5 projects. Decide who maintains it |
| Nobody maintains it after turnover | Watch | Name the owner role before building |

## Changing this roadmap

- To add something, say what comes off.
- Move work to a later release instead of moving a cycle's end date.
- Review the order at the end of each cycle, not every week.
