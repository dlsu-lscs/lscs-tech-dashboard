import { z } from 'zod';

const required = z.string().min(1);
/** Only needed when its integration is turned on. */
const optional = z.string().trim().default('');

const INTEGRATIONS = ['core', 'github', 'discord'] as const;
type IntegrationName = (typeof INTEGRATIONS)[number];
const NEEDS: Record<IntegrationName, string[]> = {
  core: ['CORE_API_URL', 'CORE_API_KEY', 'CORE_COMMITTEES'],
  github: ['GITHUB_APP_ID', 'GITHUB_APP_PRIVATE_KEY', 'GITHUB_WEBHOOK_SECRET'],
  discord: ['DISCORD_BOT_TOKEN', 'DISCORD_HEADS_CHANNEL_ID'],
};

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().default(4000),
    DATABASE_URL: required,
    BETTER_AUTH_SECRET: z.string().min(32),
    BETTER_AUTH_URL: z.url(),
    GOOGLE_CLIENT_ID: required,
    GOOGLE_CLIENT_SECRET: required,
    CORE_API_URL: z.union([z.literal(''), z.url()]).default(''),
    CORE_API_KEY: optional,
    /** Core committee codes that make up the tech division, separated by commas. */
    CORE_COMMITTEES: optional,
    GITHUB_APP_ID: optional,
    GITHUB_APP_PRIVATE_KEY: optional,
    GITHUB_WEBHOOK_SECRET: optional,
    DISCORD_BOT_TOKEN: optional,
    DISCORD_HEADS_CHANNEL_ID: optional,
    /** Integrations that are switched off are skipped and shown as off in the admin page. */
    INTEGRATIONS: z
      .string()
      .default('core,github,discord')
      .transform((value) =>
        value
          .split(',')
          .map((name) => name.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.enum(INTEGRATIONS))),
  })
  .transform((env) => ({
    ...env,
    CORE_COMMITTEES: env.CORE_COMMITTEES.split(',')
      .map((code) => code.trim())
      .filter(Boolean),
    GITHUB_APP_PRIVATE_KEY: env.GITHUB_APP_PRIVATE_KEY.replaceAll('\\n', '\n'),
  }));

export type Config = z.infer<typeof schema>;

/** Stops the app at startup when a setting is missing, naming it without printing values. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = schema.safeParse(env);
  // A setting is required only when its integration is on, so dormant ones need no secrets.
  // This is checked even when other settings are wrong, so every problem is named at once.
  const on = (env.INTEGRATIONS ?? 'core,github,discord').split(',').map((name) => name.trim());
  const needed = INTEGRATIONS.filter((name) => on.includes(name))
    .flatMap((name) => NEEDS[name])
    .filter((key) => !env[key]?.trim());
  const names = [
    ...new Set([
      ...(result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'))),
      ...needed,
    ]),
  ];
  if (!result.success || names.length > 0) {
    throw new Error(`Missing or invalid settings: ${names.join(', ')}. See .env.example.`);
  }
  return result.data;
}
