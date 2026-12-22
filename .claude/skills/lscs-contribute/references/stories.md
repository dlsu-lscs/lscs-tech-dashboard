# User Stories and breaking them into issues

From the Project Management & Technical Leadership Manual V1.0.0.

The Project Manager (PM) owns the story, its acceptance criteria and its priority. The PM and Tech Lead refine it and split it into issues together. Draft for them; do not decide scope or priority, and ask about anything you don't know.

## 1. Story

A story describes what the user gets, not how it is built.

```markdown
[STORY] <Feature name>

As a <type of user>, I want <goal>, so that <reason or benefit>.

## Acceptance criteria
- [ ] (something a person can see or test)
```

Include what happens when things go wrong, such as "Invalid credentials show an error."

## 2. Issues

Split the story by domain. Use only the domains it needs, but think about the whole product, not just the repository you are in. LSCS projects often keep the web app and the API in separate repositories, so a story in the API repository may still need `[DESIGN]` and `[FRONTEND]` issues. Say which repository each issue belongs to, or ask.

| Prefix | Covers |
|---|---|
| `[DESIGN]` | User flows, mockups, prototypes, interaction states |
| `[FRONTEND]` | Components, behavior, API integration |
| `[BACKEND]` | APIs, logic, database, validation, tests |
| `[DEVOPS]` | CI/CD, infrastructure, environments, deployment, security |

Example for `[STORY] User Login`:
- `[DESIGN] Design login page and error states`
- `[FRONTEND] Connect login form to authentication API`
- `[BACKEND] Create authentication endpoint`

Each issue says what must change and what counts as complete. "Fix login" is too vague; this is enough:

```markdown
[FRONTEND] Display authentication errors

Show an error when login credentials are invalid.

Complete when:
- [ ] Error is visible.
- [ ] User input remains intact.
- [ ] User can retry.
```

Link each issue to its story, and say which issues must be finished first.

## 3. When the story is done

Merged PRs do not finish a story. It is done after its work is on staging and the PM has checked the acceptance criteria there. For that reason, a PR closes its own issue, not the story.
