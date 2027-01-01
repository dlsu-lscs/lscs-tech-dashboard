// Signs you in locally without Google, as someone from the sample data.
// npm run dev:session          opens a page where you choose who to be
// npm run dev:session -- ana   prints that person's cookie, for scripts
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { eq } from 'drizzle-orm';
import { connect, type Db } from './client.ts';
import * as t from './schema.ts';

/** Only for local and test databases. There is no such way in through the app itself. */
export function assertLocal(databaseUrl: string) {
  const { hostname, pathname } = new URL(databaseUrl);
  const local = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(hostname);
  if (process.env.NODE_ENV === 'production' || !local || !/_(dev|test)$/.test(pathname)) {
    throw new Error('This only works on a local database whose name ends in _dev or _test.');
  }
}

export async function createSession(db: Db, email: string, secret: string) {
  const person = await db.query.people.findFirst({ where: eq(t.people.email, email) });
  if (!person) throw new Error(`${email} isn’t in the local database.`);
  const [user] = await db
    .insert(t.user)
    .values({ id: randomUUID(), name: person.fullName, email, emailVerified: true })
    .onConflictDoUpdate({ target: t.user.email, set: { name: person.fullName } })
    .returning({ id: t.user.id });
  if (!user) throw new Error('Could not create the user.');
  const token = randomBytes(24).toString('hex');
  await db.insert(t.session).values({
    id: randomUUID(),
    token,
    userId: user.id,
    expiresAt: new Date(Date.now() + 86_400_000),
  });
  const signature = createHmac('sha256', secret).update(token).digest('base64');
  return { name: 'better-auth.session_token', value: encodeURIComponent(`${token}.${signature}`) };
}

/** Who is who in the made-up sample data. */
const SAMPLE: Record<string, string> = {
  'boss@dlsu.edu.ph': 'division head',
  'head@dlsu.edu.ph': 'head who decides on late work',
  'lead@dlsu.edu.ph': 'Project Manager of Study Hub',
  'tech@dlsu.edu.ph': 'Tech Lead of Study Hub',
  'lead2@dlsu.edu.ph': 'runs Form Checker',
  'ana@dlsu.edu.ph': 'member with late work',
  'ben@dlsu.edu.ph': 'member who is blocked',
  'cara@dlsu.edu.ph': 'not involved in Study Hub',
  'admin@dlsu.edu.ph': 'admin',
};
const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function listPeople(db: Db) {
  const [people, grants] = await Promise.all([
    db.query.people.findMany({ where: eq(t.people.active, true) }),
    db.query.roleGrants.findMany(),
  ]);
  const isHead = (id: string) =>
    grants.some((g) => g.personId === id && g.role === 'division_head');
  return people
    .map((p) => ({
      ...p,
      role: SAMPLE[p.email] ?? (isHead(p.id) ? 'division head' : 'contributor'),
    }))
    .sort(
      (a, b) => Number(isHead(b.id)) - Number(isHead(a.id)) || a.fullName.localeCompare(b.fullName),
    );
}

/** Cookies are shared between ports, so this page can sign you in to the one on port 3000. */
function servePicker(db: Db, secret: string) {
  const answer = async (who: string | null) => {
    if (who === null) {
      const items = (await listPeople(db)).map(
        (p) =>
          `<li><a href="/?as=${encodeURIComponent(p.email)}">${escape(p.fullName)}</a>, ${escape(p.role)}</li>`,
      );
      return {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
        body: `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Local sign-in</title><style>body{font:18px/2 system-ui;margin:2rem;background:#0c1219;color:#e9edf2}a{color:#f0cd4e}</style><h1>Who do you want to be?</h1><ul>${items.join('')}</ul>`,
      };
    }
    const { name, value } = await createSession(db, who, secret);
    return {
      status: 302,
      headers: {
        'set-cookie': `${name}=${value}; Path=/; HttpOnly; SameSite=Lax`,
        location: 'http://localhost:3000/',
      },
    };
  };
  const server = createServer((req, res) => {
    const { pathname, searchParams } = new URL(req.url ?? '/', 'http://localhost');
    if (pathname !== '/') {
      res.writeHead(404).end();
      return;
    }
    answer(searchParams.get('as')).then(
      ({ status, headers, body }) => res.writeHead(status, headers).end(body),
      () =>
        res.writeHead(404).end('That didn’t work. Go back, refresh the page, and choose again.'),
    );
  });
  server.listen(3999, 'localhost', () => {
    console.log('Open http://localhost:3999 and choose who to be. Press Ctrl+C to stop.');
  });
}

if (import.meta.main) {
  const { DATABASE_URL: url = '', BETTER_AUTH_SECRET: secret = '' } = process.env;
  assertLocal(url);
  const { db, pool } = connect(url);
  const who = process.argv[2];
  if (who) {
    const cookie = await createSession(db, who.includes('@') ? who : `${who}@dlsu.edu.ph`, secret);
    console.log(`${cookie.name}=${cookie.value}`);
    await pool.end();
  } else {
    servePicker(db, secret);
  }
}
