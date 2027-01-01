# Deploying to Dokploy

How to run the dashboard on LSCS's Dokploy (`dash.dlsu-lscs.org`). These steps are how the dev deployment was set up.

The dashboard is **three services in one Dokploy project**: a PostgreSQL database, the API, and the web app. Both apps share **one web address**, and Traefik sends `/api` to the API. One address keeps sign-in cookies simple and safe, so the API doesn't get its own `.api.` address.

| Environment | Branch | Address                      | Server                                |
| ----------- | ------ | ---------------------------- | ------------------------------------- |
| Dev         | `dev`  | `tech.dev.app.dlsu-lscs.org` | The dev server (`*.dev.app` → 205.189.160.5) |
| Production  | `main` | `tech.app.dlsu-lscs.org`     | The main server (`*.app` → 167.253.157.145)   |

Cloudflare already sends every `name.dev.app.dlsu-lscs.org` to the dev server and every `name.app.dlsu-lscs.org` to the main one, so **no DNS change is needed**. Create all three services **on the server that matches the address**. If Dokploy's "Validate DNS" says the address points elsewhere, the services are on the wrong server.

## Before you start

- Access to Dokploy, and to a Google Cloud project that LSCS will keep. Don't use one person's DLSU account or an account that is being retired.
- A place in Bitwarden for the secrets below.
- The repo is public, so Dokploy can read it without a key.

## 1. Google sign-in

In Google Cloud, under **Google Auth Platform**:

- **Audience:** External. While in Testing, add each person's DLSU email as a test user, or publish the app.
- **Data access:** no extra scopes. Only name and email are used.
- **Clients → Create client → Web application:**
  - Authorized JavaScript origins: `https://tech.dev.app.dlsu-lscs.org` (and `http://localhost:3000` for local testing)
  - Authorized redirect URIs: `https://tech.dev.app.dlsu-lscs.org/api/auth/callback/google` (and `http://localhost:3000/api/auth/callback/google`)

Copy the client ID and secret straight away. The dashboard itself only accepts verified `dlsu.edu.ph` accounts.

## 2. Database

**Create Service** → **Database** → **PostgreSQL**, on the right server:

- Database name and user: for example `tech-dashboard`
- Password: `openssl rand -hex 32`
- Docker image: `postgres:18`, the version the dashboard is tested on
- No external port. Only the API connects to it.

Deploy it, then copy the **Internal Connection URL** from its **General** tab.

## 3. API

**Create Service** → **Application**, on the same server:

| Setting                         | Value                                                 |
| ------------------------------- | ----------------------------------------------------- |
| Provider                        | Git, `https://github.com/dlsu-lscs/lscs-tech-dashboard`, branch `dev` |
| Build Path                      | `/`                                                   |
| Build type                      | Dockerfile                                            |
| Docker File                     | `apps/api/Dockerfile`                                 |
| Docker Context Path             | `.` **typed in**                                      |
| Command (Advanced)              | `sh -c "node src/db/migrate.ts && node src/server.ts"` |

- **Type the `.` in Docker Context Path.** Left empty, Dokploy builds from the Dockerfile's own folder, and the build fails with "not found" for `package.json` and `packages/shared`.
- The command applies database changes before each start. That's fine for dev. For production, run migrations as a separate step with their own database account (see `TECH_SPEC.md`).

**Environment** (the main Environment box, not build-time arguments):

```env
DATABASE_URL=<Internal Connection URL from step 2>
BETTER_AUTH_SECRET=<openssl rand -base64 32>
BETTER_AUTH_URL=https://tech.dev.app.dlsu-lscs.org
GOOGLE_CLIENT_ID=<from step 1>
GOOGLE_CLIENT_SECRET=<from step 1>
INTEGRATIONS=
```

Keep `INTEGRATIONS=` even though it's empty. Without it, the API assumes LSCS Core, GitHub and Discord are all on, and refuses to start without their settings. Environment changes apply on the next **Deploy**.

**Domain:**

| Field             | Value                        |
| ----------------- | ---------------------------- |
| Host              | `tech.dev.app.dlsu-lscs.org` |
| Path              | `/api`                       |
| Internal Path     | `/api`                       |
| Strip Path        | Off                          |
| Container Port    | `4000`                       |
| HTTPS             | On, Let's Encrypt            |
| Custom Entrypoint | Off                          |

Internal Path must also be `/api`, because the API's routes start with it.

## 4. Web app

**Create Service** → **Application**, on the same server and from the same repo and branch:

- Build Path `/`, Docker File `apps/web/Dockerfile`, Docker Context Path `.` typed in
- Environment: none
- Domain: the same host, Path `/`, Internal Path `/`, Container Port `3000`, HTTPS on, Custom Entrypoint off

## 5. First sign-in

In the **API** app, open its **terminal** and run, with your DLSU email and the real dates:

```bash
cd /app/apps/api
node src/db/migrate.ts
node src/db/setup.ts --email you@dlsu.edu.ph --name "Your Name" \
  --year "41st LSCS" --from 2026-09-01 --to 2027-08-31 \
  --term "Term 2,2027-01-04,2027-04-10"
```

Then open the address and sign in with Google. In **Admin**, add members and teams.

## 6. GitHub: projects, issues, reviews and sprints

1. **Create a GitHub App** in **dlsu-lscs → Settings → Developer settings → GitHub Apps**:
   - Webhook URL: `https://tech.dev.app.dlsu-lscs.org/api/v1/webhooks/github`, with a random webhook secret
   - Repository permissions: Issues **Read-only**, Pull requests **Read-only**, Metadata **Read-only**. Nothing else.
   - Organization permissions: Projects **Read-only**, for sprints
   - Events: Issues, Pull request, Pull request review
   - Installable only on this account
2. Note its **App ID**, and generate a **private key** at the bottom of its General page.
3. **Install** it on `dlsu-lscs` with **Only select repositories**, choosing the project repos.
4. Add to the API's environment, then **Deploy**:

   ```env
   INTEGRATIONS=github
   GITHUB_APP_ID=<App ID>
   GITHUB_APP_PRIVATE_KEY=<the .pem file on one line, with \n at each line break>
   GITHUB_WEBHOOK_SECRET=<the webhook secret>
   ```

5. Fill the dashboard in the API's terminal:

   ```bash
   cd /app/apps/api
   node src/db/import-github.ts
   ```

   It adds LSCS's projects from `src/db/lscs-projects.ts`, connects their repos, and reads their full history from GitHub, which takes about 10 minutes. It's safe to run again: it only adds what's missing and never deletes. Add `--stories` to also turn GitHub stories into deliverables with no owner or date, so leads can give each one an owner and a date. Without it, stories wait on each project page under "New stories on GitHub".

6. **Set up the shared sprint.** In **dlsu-lscs → Projects**, make one board for the whole division and add an **Iteration** field set to two weeks. Put its number, from the end of its web address, in the API's environment and **Deploy**:

   ```env
   GITHUB_SPRINT_BOARD=<number>
   ```

   Nobody is warned about a team with no plan until this is set. In each board's **Workflows**, turn off **Auto-close issue**, so only a Project Manager closing a story counts as checking it.
7. **Link GitHub accounts** in **Admin**, starting with the Project Managers.

After that, GitHub stays up to date through webhooks and an hourly check. Boards are only read hourly.

**Updating from a version before January 2027:** the first hourly check after deploying reads every repo in full again, which takes about 10 minutes. Nothing entered in the dashboard changes. Afterward, each project's page asks once whether everything merged to `main` so far is live.

## 7. LSCS Core: who can use the dashboard, and their roles

Once Core is connected, it decides who gets in. Everyone with a dashboard role there can sign in, with that role, and nobody else can. The Admin page then stops changing people, access and roles.

1. **In [Core](https://core.dev.app.dlsu-lscs.org), open Connected tools and add the dashboard.** Give it these roles, and these rules for the Technology division:

   | Role | Rule |
   | --- | --- |
   | `division_head` | EVP |
   | `head` | VP, and Deputy VP |
   | `member` | AVP, Committee Trainee, and Junior Officer |
   | `admin` | None. Give it to a person, with a reason |

   Regular members aren't officers, so Core only returns them if you give them `member` one by one.
2. **Check the dashboard's officer year** matches Core's (September 1 to August 31), and that everyone added by hand is in Core with the same DLSU email, you included. Anyone missing loses access.
3. **Make a key** for the dashboard in Core. It's shown only once, so put it straight into the API's environment, then **Deploy**:

   ```env
   INTEGRATIONS=core,github
   CORE_API_URL=https://core.dev.api.dlsu-lscs.org
   CORE_API_KEY=<the key>
   ```

4. In **Admin → Integrations**, run **Sync members from LSCS Core now**. The first sync of an officer year has to be confirmed. Check the list in Core before you confirm.

After that, Core is asked about each person when they sign in and every 5 minutes while they use the dashboard, and everyone is synced every hour. If Core is down, the dashboard keeps its last answers. If Core gives nobody `division_head`, or more than 20% of people would disappear at once, the sync changes nothing and the reason shows in **Admin → Integrations**.

## After that

- **Updates:** turn on **Autodeploy** for both apps, so merging into `dev` redeploys them.
- **Before real member data goes in:** set up backups in the database's **Backups** tab, saved to LSCS's Garage storage, and restore one to check it works.

## When something is wrong

| What you see | Usual cause |
| --- | --- |
| Traefik's plain "404 page not found" | The services are on a different server than the address points to, or the domain has Custom Entrypoint on, or Traefik has no file for the app (check **Traefik File System**) |
| 502 Bad Gateway on `/api` | The API isn't running. Check its **Logs** tab |
| 500 on `/api` with no `x-request-id` header | The request reached the web app, because the API's domain is missing or has a different host |
| `Missing or invalid settings: ...` in the API's logs | The environment didn't reach the API: wrong app, wrong box, or not redeployed |
| "Continue with Google" fails with a 500 | The database tables don't exist yet. Run `node src/db/migrate.ts` |
| "The shared sprint board couldn’t be found" in Admin | `GITHUB_SPRINT_BOARD` is wrong, the board has no Iteration field, or the GitHub App can't read organization projects |
| Core sync: "gives nobody a dashboard role" or "nobody the division_head role" | A rule is missing on Core's Connected tools page, or the key belongs to another tool |
| `Cannot find module` in the terminal | The terminal isn't in `/app/apps/api`, or it's the web app's terminal |
