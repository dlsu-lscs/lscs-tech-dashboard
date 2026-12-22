# Deploying to Dokploy

How to run the dashboard on LSCS's Dokploy server (`dash.dlsu-lscs.org`). It follows how LSCS CMS was deployed (see `docs/lscs-cms-infra` in `lscs-infra`).

The dashboard is **three services in one Dokploy project**: a PostgreSQL database, the API, and the web app. Both apps share **one web address**, and Traefik sends `/api` to the API. One address keeps sign-in cookies simple and safe, so the API doesn't get its own `.api.` address.

The examples use `tech.app.dlsu-lscs.org`. Replace it with the address you choose.

## Before you start

- Access to Dokploy, Cloudflare (the RND account), and the RND Google Cloud console. Ask Senior DevSecOps.
- A place in Bitwarden for the secrets below.
- Dokploy reads this private repo through the organization's GitHub app, which can see all repos.

## 1. DNS (Cloudflare)

```dns
CNAME | tech.app | dash.dlsu-lscs.org | DNS only | TTL: Auto
```

## 2. Google sign-in (RND Google Cloud console)

Create an **OAuth client** of type "Web application":

- Authorized JavaScript origin: `https://tech.app.dlsu-lscs.org`
- Authorized redirect URI: `https://tech.app.dlsu-lscs.org/api/auth/callback/google`

Store the client ID and secret in Bitwarden. The dashboard itself only accepts verified `dlsu.edu.ph` accounts.

## 3. Database

**Create Project** → **Create Service** → **Database** → **PostgreSQL**:

- Name and user: `dashboard`
- Password: `openssl rand -hex 32`
- No external port. Only the API connects to it.

Deploy it, then copy its **internal connection URL**.

## 4. API

**Create Service** → **Application**:

| Setting            | Value                                                     |
| ------------------ | --------------------------------------------------------- |
| Source             | GitHub, `dlsu-lscs/lscs-tech-dashboard`, branch `dev`     |
| Build type         | Dockerfile                                                |
| Dockerfile path    | `apps/api/Dockerfile`                                     |
| Build context      | `.` (the repo root, because it needs `packages/shared`)   |
| Command (Advanced) | `sh -c "node src/db/migrate.ts && node src/server.ts"`    |

The command applies database changes before each start. That's fine for a dev environment. For production, run migrations as a separate step with their own database account, so the app's account can't change tables (see `TECH_SPEC.md`).

**Environment:**

```env
DATABASE_URL=<internal URL from step 3>
BETTER_AUTH_SECRET=<openssl rand -base64 32>
BETTER_AUTH_URL=https://tech.app.dlsu-lscs.org
GOOGLE_CLIENT_ID=<from step 2>
GOOGLE_CLIENT_SECRET=<from step 2>
INTEGRATIONS=
```

Keep `INTEGRATIONS=` even though it's empty. Without it, the API assumes LSCS Core, GitHub and Discord are all on, and refuses to start without their settings. Each one is turned on later by adding its name and its settings from `.env.example`.

**Domain:**

| Host                     | Path   | Container port | Strip path | HTTPS               |
| ------------------------ | ------ | -------------- | ---------- | ------------------- |
| `tech.app.dlsu-lscs.org` | `/api` | 4000           | Off        | On, Let's Encrypt   |

Strip path must be off, because the API's routes start with `/api`.

## 5. Web app

**Create Service** → **Application**, from the same repo and branch:

- Dockerfile path: `apps/web/Dockerfile`
- Build context: `.`
- Environment: none
- Domain: `tech.app.dlsu-lscs.org`, path `/`, port 3000, HTTPS on

## 6. First sign-in

1. In the API's **terminal** in Dokploy, create the officer year and the first division head. Use the real dates:

   ```bash
   node src/db/setup.ts --email you@dlsu.edu.ph --name "Your Name" \
     --year "41st LSCS" --from 2026-10-01 --to 2027-09-30 \
     --term "Term 2,2027-01-04,2027-04-10"
   ```

2. Open `https://tech.app.dlsu-lscs.org` and sign in with Google.
3. In **Admin**, add members, then create teams and projects.

The server starts empty. Data from `npm run snapshot` stays on the computer that made it.

## After that

- **Updates:** turn on **Autodeploy** for both apps, so merging into `dev` redeploys them.
- **Before real member data goes in:** set up backups in the database's **Backups** tab, saved to LSCS's Garage storage, and restore one to check it works.
- **Problems:** check the app's **Logs** tab. A missing or wrong setting is named there, without its value.
