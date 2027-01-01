import { randomUUID } from 'node:crypto';
import * as body from '@lscs/shared';
import { toNodeHandler } from 'better-auth/node';
import { asc, eq, sql } from 'drizzle-orm';
import express, { type Request, type Response } from 'express';
import { z } from 'zod';
import type { Auth } from './auth.ts';
import type { Config } from './config.ts';
import type { Database } from './db/client.ts';
import * as t from './db/schema.ts';
import * as admin from './features/admin/service.ts';
import * as deliverables from './features/deliverables/service.ts';
import * as followUps from './features/follow-ups/service.ts';
import { loadActor, type Actor } from './features/people/actor.ts';
import { attention, me, setDms } from './features/people/me.ts';
import * as projects from './features/projects/service.ts';
import { confirmRelease, setLaunch } from './features/projects/shipping.ts';
import { teamsFor } from './features/projects/teams.ts';
import { sprintOverview } from './features/sprints/service.ts';
import { AppError, errorHandler, forbidden, notFound } from './http/errors.ts';
import { noCoreCheck, type CoreCheck } from './integrations/core-check.ts';
import { NeedsConfirmation, syncCore } from './integrations/core.ts';
import { saveDelivery, type Github } from './integrations/github.ts';
import { recordSync } from './jobs.ts';

export interface AppDeps {
  config: Config;
  db: Database;
  github: Github;
  /** Mounts sign-in. Left out in tests, which supply `emailOf` instead. */
  auth?: Auth;
  /** The verified email of whoever is making the request, taken only from their session. */
  emailOf: (req: Request) => Promise<string | null>;
  /** Asks LSCS Core again about someone whose access hasn't been checked for a few minutes. */
  checkWithCore?: CoreCheck;
  now?: () => Date;
}

const params = z.object({ id: z.uuid() });

export function createApp({
  config,
  db,
  github,
  auth,
  emailOf,
  checkWithCore = noCoreCheck,
  now = () => new Date(),
}: AppDeps) {
  const app = express();
  app.disable('x-powered-by');
  // Traefik is the one proxy in front of this app.
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.locals.requestId = randomUUID();
    res.set({ 'x-request-id': res.locals.requestId, 'cache-control': 'no-store' });
    next();
  });

  app.get('/api/v1/health/live', (_req, res) => void res.json({ ok: true }));
  app.get('/api/v1/health/ready', async (_req, res) => {
    await db.execute(sql`select 1`);
    res.json({ ok: true });
  });

  // Both of these need the raw request, so they come before the JSON parser.
  if (auth) app.all('/api/auth/*splat', toNodeHandler(auth));
  app.post(
    '/api/v1/webhooks/github',
    express.text({ type: 'application/json', limit: '5mb' }),
    async (req, res) => {
      const raw = typeof req.body === 'string' ? req.body : '';
      const signature = req.get('x-hub-signature-256') ?? '';
      if (!raw || !signature || !(await github.verify(raw, signature).catch(() => false))) {
        throw new AppError(401, 'That signature isn’t valid.');
      }
      await saveDelivery(
        db,
        z.string().min(1).max(100).parse(req.get('x-github-delivery')),
        req.get('x-github-event') ?? '',
        JSON.parse(raw),
      );
      res.status(202).json({ ok: true });
    },
  );

  app.use(express.json({ limit: '100kb' }));
  // Cookies are sent by the browser on their own, so changes must come from our own pages.
  app.use((req, _res, next) => {
    const origin = req.get('origin');
    const safe = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if (!safe && origin && origin !== new URL(config.BETTER_AUTH_URL).origin) throw forbidden();
    next();
  });

  const api = express.Router();
  type Handler = (ctx: {
    actor: Actor;
    req: Request;
    res: Response;
    now: Date;
  }) => Promise<unknown>;
  /** Every route below requires an active member. The answer is sent as JSON, or 204 if empty. */
  const route = (
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    handler: Handler,
  ) =>
    api[method](path, async (req, res) => {
      const at = now();
      const email = await emailOf(req);
      if (!email) throw new AppError(401, 'Please sign in.');
      await checkWithCore(email, at);
      const actor = await loadActor(db, email, at);
      if (!actor) throw new AppError(403, 'This account isn’t an active member.');
      const result = await handler({ actor, req, res, now: at });
      if (result === undefined) res.status(204).end();
      else res.json(result);
    });
  const idOf = (req: Request) => {
    const parsed = params.safeParse(req.params);
    if (!parsed.success) throw notFound();
    return parsed.data.id;
  };

  route('get', '/me', ({ actor, now }) =>
    me(db, actor, now, config.INTEGRATIONS.includes('discord')),
  );
  route('put', '/me/discord-dms', ({ actor, req }) =>
    setDms(db, actor, body.discordDms.parse(req.body).enabled),
  );
  route('get', '/teams', ({ actor, now }) => teamsFor(db, actor, now));
  route('get', '/attention', ({ actor, now }) => attention(db, actor, now));
  /** Names only, for choosing an owner or a head. */
  route('get', '/people', async ({ actor }) =>
    db
      .select({
        id: t.people.id,
        name: t.people.fullName,
        canBeHead: sql<boolean>`exists (select 1 from ${t.roleGrants} g where g.person_id = ${t.people.id} and g.officer_year_id = ${actor.yearId} and g.role in ('head', 'division_head'))`,
      })
      .from(t.people)
      .where(eq(t.people.active, true))
      .orderBy(asc(t.people.fullName))
      .limit(500),
  );

  route('get', '/projects', ({ actor, now }) => projects.listProjects(db, actor, now));
  route('post', '/projects', ({ actor, req }) =>
    projects.createProject(db, actor, body.newProject.parse(req.body)),
  );
  route('get', '/projects/:slug', ({ actor, req, now }) =>
    projects.projectDetail(db, actor, String(req.params.slug), now),
  );
  route('put', '/projects/:id/notes', ({ actor, req, now }) =>
    projects.saveNotes(db, actor, idOf(req), body.projectNotes.parse(req.body), now),
  );
  route('put', '/projects/:id/assignment', ({ actor, req }) =>
    projects.assign(db, actor, idOf(req), body.projectAssignment.parse(req.body)),
  );
  route('post', '/projects/:id/releases', ({ actor, req, now }) =>
    confirmRelease(db, actor, idOf(req), body.releaseAnswer.parse(req.body), now),
  );
  route('post', '/projects/:id/launch-dates', ({ actor, req, now }) =>
    setLaunch(db, actor, idOf(req), body.launchDate.parse(req.body), now),
  );
  route('patch', '/projects/:id/stage', ({ actor, req }) =>
    projects.changeStage(db, actor, idOf(req), body.stageChange.parse(req.body)),
  );
  route('get', '/projects/:id/issues', ({ req }) => projects.linkableIssues(db, idOf(req)));
  route('post', '/projects/:id/deliverables', async ({ actor, req, res, now }) => {
    const created = await deliverables.propose(
      db,
      actor,
      idOf(req),
      body.newDeliverable.parse(req.body),
      now,
    );
    res.status(201);
    return created;
  });

  route('get', '/sprints', ({ actor, req, now }) =>
    sprintOverview(db, actor, now, body.sprintFilter.parse(req.query).project),
  );

  route('get', '/deliverables/:id', ({ actor, req, now }) =>
    deliverables.detail(db, actor, idOf(req), now),
  );
  route('put', '/deliverables/:id/offer', ({ actor, req, now }) =>
    deliverables.offer(db, actor, idOf(req), body.newOffer.parse(req.body), now),
  );
  route('post', '/deliverables/:id/acceptance', ({ actor, req, now }) =>
    deliverables.respond(db, actor, idOf(req), body.acceptance.parse(req.body), now),
  );
  route('post', '/deliverables/:id/updates', ({ actor, req, now }) =>
    deliverables.update(db, actor, idOf(req), body.weeklyUpdate.parse(req.body), now),
  );
  route('post', '/deliverables/:id/completion', ({ actor, req, now }) =>
    deliverables.complete(db, actor, idOf(req), body.completion.parse(req.body), now),
  );
  route('post', '/deliverables/:id/extensions', ({ actor, req, now }) =>
    deliverables.extend(db, actor, idOf(req), body.extension.parse(req.body), now),
  );
  route('post', '/deliverables/:id/blockers', ({ actor, req, now }) =>
    deliverables.block(db, actor, idOf(req), body.blocker.parse(req.body).reason, now),
  );
  route('delete', '/blockers/:id', ({ actor, req, now }) =>
    deliverables.unblock(db, actor, idOf(req), now),
  );
  route('post', '/deliverables/:id/decisions', ({ actor, req, now }) =>
    deliverables.decide(db, actor, idOf(req), body.decision.parse(req.body), now),
  );
  route('put', '/deliverables/:id/issues', ({ actor, req }) =>
    deliverables.linkIssues(db, actor, idOf(req), body.linkedIssues.parse(req.body).issueIds),
  );

  route('get', '/follow-ups', ({ actor }) => followUps.listFollowUps(db, actor));
  route('patch', '/follow-ups/:id', ({ actor, req, now }) =>
    followUps.handleFollowUp(db, actor, idOf(req), body.followUpAction.parse(req.body), now),
  );
  route('put', '/follow-ups/:id/response', ({ actor, req }) =>
    followUps.respondToFollowUp(db, actor, idOf(req), body.followUpResponse.parse(req.body)),
  );

  route('get', '/exam-modes', ({ now }) => admin.listExamModes(db, now));
  route('post', '/exam-modes', ({ actor, req }) =>
    admin.addExamMode(db, actor, body.examMode.parse(req.body)),
  );
  route('delete', '/exam-modes/:id', ({ actor, req }) =>
    admin.removeExamMode(db, actor, idOf(req)),
  );

  route('get', '/admin/people', ({ actor }) => admin.listPeople(db, actor));
  route('post', '/admin/people', ({ actor, req }) =>
    admin.addMembers(db, actor, config, body.newMembers.parse(req.body)),
  );
  route('put', '/admin/people/:id/access', ({ actor, req }) =>
    admin.setAccess(db, actor, config, idOf(req), body.personAccess.parse(req.body).active),
  );
  route('put', '/admin/people/:id/accounts', ({ actor, req }) =>
    admin.setAccounts(db, actor, idOf(req), body.accountLinks.parse(req.body)),
  );
  route('put', '/admin/people/:id/roles', ({ actor, req }) =>
    admin.setRoles(db, actor, config, idOf(req), body.roles.parse(req.body)),
  );
  route('post', '/admin/teams', ({ actor, req }) =>
    admin.saveTeam(db, actor, null, body.team.parse(req.body)),
  );
  route('put', '/admin/teams/:id', async ({ actor, req }) => {
    await admin.saveTeam(db, actor, idOf(req), body.team.parse(req.body));
  });
  route('post', '/admin/officer-years', ({ actor, req }) =>
    admin.createYear(db, actor, body.newOfficerYear.parse(req.body)),
  );
  route('post', '/admin/repos', async ({ actor, req }) => {
    admin.requireManager(actor);
    const { fullName, projectId } = body.repo.parse(req.body);
    await github.addRepo(db, fullName, projectId);
  });
  route('get', '/admin/integrations', ({ actor }) => admin.integrations(db, actor, config));
  /** Runs the Core sync now. A large change is refused until someone confirms it. */
  route('post', '/admin/core-sync', async ({ actor, req, now }) => {
    admin.requireManager(actor);
    const { confirmed } = body.coreSync.parse(req.body);
    try {
      await recordSync(db, 'core', () => syncCore(db, config, now, { confirmed }));
    } catch (error) {
      if (error instanceof NeedsConfirmation) throw new AppError(409, error.message);
      throw new AppError(502, 'LSCS Core didn’t give us a usable answer. Nothing was changed.');
    }
  });

  app.use('/api/v1', api);
  app.use(() => {
    throw notFound();
  });
  app.use(errorHandler);
  return app;
}
