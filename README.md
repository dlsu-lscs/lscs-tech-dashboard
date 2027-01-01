# LSCS Tech Dashboard

Helps the LSCS tech division's leaders make sure every team delivers each sprint. It shows what each team planned and shipped, who owns what, what's stuck, and whose turn it is to act.

**Status:** Release 1 is built and tested with made-up data. It isn't connected to the real LSCS Core, GitHub, Discord, or Google sign-in yet, and it isn't deployed. Each integration can stay off, and people can be added in the Admin page until LSCS Core is connected.

## Run it on your computer

You need Node.js 26 and Docker.

```bash
npm ci
cp .env.example .env    # works as it is for local use
npm run db:up           # starts PostgreSQL on port 5434
npm run db:migrate
npm run db:seed         # made-up people and projects. Erases your local data
npm run dev:api         # in one terminal
npm run dev:web         # in another, then open http://localhost:3000
```

Google sign-in needs real settings. Locally, sign in as a sample person instead:

```bash
npm run dev:session     # then open http://localhost:3999 and click a name
```

To see LSCS's real projects instead, copy them once from GitHub with your own `gh` login:

```bash
npm run snapshot        # public repos only, saved on your computer and never committed
npm run db:seed:real    # erases your local data
```

After that, `npm run refresh` brings in what changed on GitHub and keeps everything you've entered.

To include sprints from GitHub project boards, allow your `gh` login to read them once: `gh auth refresh -s read:project`. Sprints kept as milestones work without it.

Use `localhost`, not your computer's IP address. Sign-in and saving only work from one address.

## Check your changes

```bash
npm run check           # format, lint, types, tests, and build
npm run test:e2e        # browser tests. Run "npx cypress install" once first
```

The tests need the database running, and a second one just for them. Create it once:

```bash
docker compose exec db createdb -U dashboard dashboard_test
```

## Change the database

Edit `apps/api/src/db/schema.ts`, then run `npm run db:generate`. Never edit a migration that has been merged.

## Set up a new installation

After running the migrations, create the first officer year and division head. Everything else happens in the app.

```bash
npm run setup -- --email name@dlsu.edu.ph --name "Full Name" --year "41st LSCS" \
  --from 2026-10-01 --to 2027-09-30 --term "Term 2,2027-01-04,2027-04-17"
```

## Where things are

| Path | What's there |
|---|---|
| `apps/api/src/features` | The rules, grouped by feature. Limits and timings are in `settings.ts` |
| `apps/api/src/integrations` | LSCS Core, GitHub, and Discord |
| `apps/api/src/jobs.ts` | Everything that runs on a schedule |
| `apps/web/src/app` | Pages |
| `packages/shared` | Validation and types used by both apps |

[SPEC.md](SPEC.md) explains the features, [TECH_SPEC.md](TECH_SPEC.md) the design, and [TASKS.md](TASKS.md) what's next.

To deploy it, follow [docs/deploy-dokploy.md](docs/deploy-dokploy.md).
