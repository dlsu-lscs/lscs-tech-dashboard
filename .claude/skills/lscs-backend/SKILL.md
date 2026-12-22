---
name: lscs-backend
description: LSCS rules for writing or changing backend code. Use whenever the user asks to add or change an API endpoint, sign-in, permissions, a database query, migration, webhook, background job, call to another service, or backend test in an LSCS repository, even for a small fix.
metadata:
  standard: Backend Engineering Standard V2.1.0
---

# LSCS backend work

## Before coding

1. Read `AGENTS.md`, the dependency file (`package.json`, `go.mod`, `pom.xml`, `requirements.txt`) and one existing feature from route to test. Copy its structure, tools and naming. Do not add a framework or library the project doesn't need. Examples below are in JavaScript and SQL; use the equivalent in this project. For new names, follow this project first, then the official docs of its language or framework, for example `snake_case` functions in Python and `MixedCaps` in Go.
2. **New backend:** use strict TypeScript. Anything else needs an approved project constraint; stop and ask the Tech Lead. Defaults are Fastify (Express 5 is also supported), PostgreSQL and Vitest (§2, §4). Existing systems keep what they have.
3. State in one or two lines: who may call this, what must never go wrong with the data, and what happens if it is called twice or at the same time. Ask the user if the answer isn't in the issue.
4. Never read `.env` files. Use `.env.example` for variable names.

## While coding

**Who is asking**
- Take the user's identity only from a verified token or session, never from the request body, query or headers.
- Check permission for the specific record: `WHERE id = $1 AND user_id = $2`. Being logged in is not enough (§6).
- For Google sign-in, use an established library to verify the ID token's signature, audience, issuer, expiry and `email_verified`. If it is DLSU-only, also check the `hd` claim.

**Input and output**
- Validate everything from outside before using it: body, params, cookies, webhooks and other services' responses (§4).
- Return chosen fields, not the raw database row.
- Send errors through the project's shared error handler, as safe JSON. Malformed input is a 4xx, not a 500. A duplicate is a 409.

**Data**
- Change the schema only through a new migration file. Never edit one that has been merged (§5).
- Put rules in the database where possible: unique, foreign key and check constraints.
- Steps that must succeed together share one transaction. For limits such as event capacity, lock the row or use one atomic statement.
- Use query parameters. Paginate lists that can grow, with a fixed sort order.
- On a partial update, change only the fields the request actually contains.

**Other services and configuration**
- Every outbound call has a timeout, for example `signal: AbortSignal.timeout(5000)`. Retry only what is safe to repeat (§7).
- Decide what happens to our data when the other service fails. If the main action is already saved, report success and log the failed extra step. For example, a failed confirmation email must not turn a saved registration into an error, because the student will try again. Do not hold a database transaction open during the call.
- Check required configuration when the app starts, and stop if any is missing. Finding out on the first request is too late. If there is no start file yet, export a check for it to call and tell the user. Do not fall back to a default database, key or URL.
- Add new variables to `.env.example` (name only) and to the docs.

## Tests (§8)

- Cover the success case, no login, **the wrong user**, invalid input, and the main failure.
- When SQL, constraints or transactions are the risk, test on a real database built by the project's migrations. A fake that ignores the SQL proves nothing.
- Tests must refuse to run unless the database is clearly for testing, such as a name ending in `_test`.
- If test files share a database, run them one at a time.
- The documented test command must work as written, and CI must run it.

## Finish

1. Connect the feature to a real route, or say plainly that it isn't connected yet.
2. Run typecheck, lint, tests and build, whichever exist. Report real results.
3. Tell the user, briefly:
   - what changed and why
   - which rules above applied, and where each is handled
   - what was not tested
   - whether a specialist should review it: sign-in, permissions, destructive migrations, transactions or personal data
4. To commit or open a PR, load `lscs-contribute`.
