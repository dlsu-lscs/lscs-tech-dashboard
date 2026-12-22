---
name: lscs-design-handoff
description: Write LSCS design issues, prepare a design for engineers to build, check a built feature against its design, and record user testing. Use when the user mentions a design issue, design handoff, "ready for dev", Figma specs for engineers, design QA, checking staging against the design, or user testing notes for an LSCS project.
metadata:
  standard: Product Design & UI/UX Manual, October 2026; Project Management & Technical Leadership Manual V1.0.0
---

# LSCS design handoff

Pick the parts you need. If the user wants an issue and wants it ready for developers, do parts 1 and 2 in the same reply; don't stop to ask first. The aim is to make the intended experience clear enough to build, not to write perfect documentation. Leave out anything that isn't relevant.

**Who decides:** the PM owns requirements and scope, the Product Designer owns the design, and the Tech Lead owns technical direction. Do not change someone else's decision silently. Never invent user research, findings or approvals.

## 1. Design issue

Title: `[DESIGN] <Short description>`, for example `[DESIGN] Improve mobile navigation`

```markdown
## Who it's for and what problem they have

## What needs to be designed

## Done when
- [ ]

## Constraints and open questions
```

Match the effort to the work. A new product or major flow should include some research or testing. A trivial change needs neither wireframes nor research.

## 2. Ready for engineering

Ask for what you can't see. If you can't open the design file, say so, fill in what the user told you, and write `NEEDED: <what>` for the rest. Don't call it ready while something important is still NEEDED.

```markdown
## Design
Link to the approved screens (exact frames, not the whole file):

## Flow
1.

## States
| Screen or part | Loading | Empty | Error | Success | Disabled |
|---|---|---|---|---|---|

## Small screens
What moves, stacks or disappears:

## Interactions
What happens on click, submit, cancel and failure:

## Text
Final wording for buttons, errors and empty states:

## Accessibility
Labels, focus order, and contrast problems to watch:

## Assets

## Open questions
```

Then list what an engineer would have to guess. Those gaps are the most useful part of the handoff. Mark a cell "n/a" when a state can't happen.

## 3. Check the built feature

Compare staging with the approved design. Judge the experience, not exact pixels.

- Can the user finish the task the way the design intended?
- Do the layout and interactions work on phone and desktop?
- Are the important states there?
- Are there major usability, accessibility or visual problems?

```markdown
**Result:** Matches the intent | Changes needed
**Checked on:** <devices and sizes actually used>

| Problem | Effect on the user | Issue to open |
|---|---|---|
| | | `[DESIGN]` or `[FRONTEND]` title |
```

Use `[FRONTEND]` when the build differs from the design, and `[DESIGN]` when the design itself needs to change.

## 4. User testing record

Test on staging, not production. It is recommended for a new product or major flow, optional for a normal feature, and usually unnecessary for a minor change.

```markdown
- **Feature:**
- **Users tested:** <number and type, no names>
- **Task:**
- **Findings:** <what they did, not only what they said>
- **Action:** fix now | backlog | defer | out of scope
```

The designer and PM review the findings together. The PM decides the priority. Unresolved design concerns go to the VP Design & Interface.

Show the user every issue before creating it.
