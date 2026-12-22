---
name: lscs-frontend
description: LSCS rules for building or changing user interfaces. Use whenever the user asks to add or change a page, component, form, layout, styling, or client-side data fetching in an LSCS repository, or to turn a Figma design into code, even for a small UI fix.
metadata:
  standard: Frontend Engineering Manual V1.0.0
---

# LSCS frontend work

## Before coding

1. Read `AGENTS.md` and `package.json`, then look at existing components and styles. Reuse them before making new ones. Follow the structure and names this project already has; don't restructure it to match another project.
   **New project, new feature folder, or TanStack Query code:** read `references/project-defaults.md` first.
2. Check the installed framework version. If `AGENTS.md` points to local docs, read the relevant page first, because your knowledge may be out of date.
3. Ask for the approved design if there should be one. **If there isn't one, say so,** keep the layout plain, and list the visual choices you made so Product Design can check them.
4. Confirm the API's real URL and response shape from its code or docs. Do not guess field names.

## While coding

- **Every view that loads data handles four states:** loading, error, empty and success. The error state says what happened and offers a way forward, such as Try again.
- **Use TanStack Query for API data in the interface:** `useQuery` to load, `useMutation` to change. Don't fetch in `useEffect` or copy the result into `useState` or Zustand. If it isn't installed, ask to add it before you write the page. Don't design around it because it is missing.
- **Throw when a request fails.** TanStack Query shows an error only if the query function throws, and `fetch` does not throw on a 404 or 500. Check `response.ok`.
- **In Next.js, keep components on the server by default.** Add `"use client"` only to the smallest part that needs interaction, state or browser APIs.
- **For everything else, use the smallest state that works:** local state first, the URL for filters and search, shared state only when it is really shared.
- **Type props and API data.** Don't use `any`.
- **Nothing secret in client code.** Any `NEXT_PUBLIC_` variable is visible to everyone. Hiding a button is not a permission check; the backend must enforce it.
- **Use real HTML:** `button` for actions, links for navigation, a `label` for every input. Keep the focus outline. Never show meaning by color alone.
- **Let layouts reflow.** Avoid fixed widths and sideways scrolling. Overflow on phones and tablets is what LSCS frontend reviewers flag most.
- **Show a message when an action fails,** not only when a page fails to load.
- **Replace placeholder data** and fixed ids before calling the feature finished, or list what is left.
- **Don't add** a library, memoization or abstraction without a present need.

**Do not change an approved flow, interaction, hierarchy or responsive behavior on your own.** If the design can't be built as drawn, explain why and suggest an option for the Tech Lead and Product Designer to agree on.

**Names** follow the official docs of the framework or language. In React and Next.js: `PostList.tsx` for components, `usePosts.ts` for hooks, `camelCase` functions, `kebab-case` folders, `PostList.test.tsx` for tests. Keep names a tool requires or generates, such as Next.js `page.tsx` and shadcn's `components/ui/button.tsx`. Next.js examples also use names like `like-button.tsx`; LSCS uses `LikeButton.tsx`. In an existing project, keep its current style and don't rename files.

## Finish

1. Run lint, typecheck, tests and build, whichever exist. Report real results.
2. If you can open the app, check a phone width (about 375px), a tablet width (about 768px), a desktop width, and keyboard-only use. If you can't, ask the user to check those.
3. Tell the user, briefly:

```markdown
**Changed:** what and why
**States:** loading / error / empty / success, and where each is handled
**Checked:** commands run, and screen sizes actually viewed
**Not checked:**
**For Product Design:** choices made without an approved design, or "none"
```

4. To commit or open a PR, load `lscs-contribute`.
