import { dirname, join } from 'node:path';
import { z } from 'zod';
import {
  type ClientPolicy,
  DEFAULT_CLIENT_HOSTS,
  DEFAULT_REDIRECT_DOMAINS,
  parseNamedHosts,
} from './oauth/policy.js';
import {
  checkServerName,
  type EnvironmentSettings,
  type ModelSettings,
  publicOrigin,
} from './settings.js';

function namedHosts(fallback: string) {
  return z
    .string()
    .default(fallback)
    .transform((value, context) => {
      try {
        return parseNamedHosts(value);
      } catch (error) {
        context.addIssue({ code: 'custom', message: (error as Error).message });
        return z.NEVER;
      }
    });
}

/** An unset variable and an empty one mean the same: not set. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

const schema = z.object({
  ATRIUM_SERVER_NAME: optional(z.string()).refine(
    (value) => value === undefined || 'name' in checkServerName(value),
    { error: 'must be a host name such as family.example' },
  ),
  ATRIUM_ADMIN_TOKEN: optional(
    z.string().min(32, 'must be at least 32 characters (try `openssl rand -hex 32`)'),
  ),
  ATRIUM_DATABASE: z.string().min(1).default('atrium.db'),
  ATRIUM_ENCRYPTION_KEY: optional(z.string()).refine(
    (value) => value === undefined || Buffer.from(value, 'base64').length === 32,
    { error: 'must be 32 bytes written as base64 (try `openssl rand -base64 32`)' },
  ),
  ATRIUM_KEY_FILE: optional(z.string().min(1)),
  ATRIUM_HOST: z.string().min(1).default('127.0.0.1'),
  ATRIUM_PORT: z.coerce.number().int().min(0).max(65_535).default(8080),
  ATRIUM_HOST_PORT: optional(z.coerce.number().int().min(1).max(65_535)),
  ATRIUM_MODEL_PROVIDER: optional(
    z.enum(['anthropic', 'openai'], { error: 'must be "anthropic" or "openai"' }),
  ),
  ATRIUM_MODEL: optional(z.string()),
  ATRIUM_MODEL_BASE_URL: optional(z.url()),
  ATRIUM_MODEL_TIMEOUT: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.coerce
      .number({ error: 'must be a number of seconds' })
      .int({ error: 'must be a whole number of seconds' })
      .min(5, 'must be at least 5 seconds')
      .max(3_600, 'must be at most 3600 seconds (an hour)')
      .default(60),
  ),
  ATRIUM_PUBLIC_URL: optional(
    z.url({ error: 'must be a URL such as https://atrium.example' }),
  ).refine((value) => value === undefined || publicOrigin(value) !== undefined, {
    error:
      'must be an https origin with no path, such as https://atrium.example (http is allowed only for localhost)',
  }),
  ATRIUM_UPDATE_CHECK: optional(z.enum(['on', 'off'], { error: 'must be "on" or "off"' })),
  ATRIUM_OAUTH_CLIENT_HOSTS: namedHosts(DEFAULT_CLIENT_HOSTS),
  ATRIUM_OAUTH_REDIRECT_DOMAINS: namedHosts(DEFAULT_REDIRECT_DOMAINS),
  ANTHROPIC_API_KEY: optional(z.string()),
  OPENAI_API_KEY: optional(z.string()),
});

/**
 * The model is set in the environment as a whole or not at all: once `ATRIUM_MODEL_PROVIDER` is
 * set, the rest it needs must be too.
 */
const withModel = schema.superRefine((values, context) => {
  const provider = values.ATRIUM_MODEL_PROVIDER;
  if (provider === undefined) {
    if (values.ATRIUM_MODEL !== undefined || values.ATRIUM_MODEL_BASE_URL !== undefined) {
      context.addIssue({
        code: 'custom',
        path: ['ATRIUM_MODEL_PROVIDER'],
        message: 'is required when ATRIUM_MODEL or ATRIUM_MODEL_BASE_URL is set',
      });
    }
    return;
  }
  if (values.ATRIUM_MODEL === undefined) {
    context.addIssue({
      code: 'custom',
      path: ['ATRIUM_MODEL'],
      message: 'is required when ATRIUM_MODEL_PROVIDER is set: the model id the filter uses',
    });
  }
  if (provider === 'anthropic' && !values.ANTHROPIC_API_KEY) {
    context.addIssue({
      code: 'custom',
      path: ['ANTHROPIC_API_KEY'],
      message: 'is required when ATRIUM_MODEL_PROVIDER is anthropic',
    });
  }
  if (provider === 'openai' && !values.ATRIUM_MODEL_BASE_URL && !values.OPENAI_API_KEY) {
    context.addIssue({
      code: 'custom',
      path: ['OPENAI_API_KEY'],
      message:
        'is required when ATRIUM_MODEL_PROVIDER is openai, unless ATRIUM_MODEL_BASE_URL is set',
    });
  }
});

export interface Config {
  readonly database: string;
  /** The key that locks the database, when it is given in the environment. */
  readonly encryptionKey?: string | undefined;
  /**
   * Where the key is kept when it is not in the environment: made there on the first start. Absent
   * for a database that lives only in memory.
   */
  readonly keyFile?: string | undefined;
  readonly host: string;
  readonly port: number;
  /**
   * The port a browser on this machine uses, when it is not `port`: Docker can publish the server
   * on another one. Only the setup link printed at start uses it.
   */
  readonly browserPort?: number | undefined;
  /** Lets scripts use the administrator API; optional, since administrators can use their keys. */
  readonly adminToken?: string | undefined;
  readonly clientPolicy: ClientPolicy;
  /**
   * How long the model may take to place what is saved at once, in milliseconds. Past it,
   * everything still undecided is kept private. A local model on a processor needs minutes.
   */
  readonly modelTimeoutMs: number;
  /**
   * Whether the daily check for a newer version may run. Off only when `ATRIUM_UPDATE_CHECK=off`;
   * otherwise the administration page turns it on or off.
   */
  readonly updateCheck: boolean;
  /** Settings fixed by the environment. Whatever is missing is asked for by the setup page. */
  readonly environment: EnvironmentSettings;
}

/**
 * Reads the configuration from environment variables, or throws listing every problem. Nothing is
 * required: a server started with no settings asks for them on its setup page.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = withModel.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `  ${issue.path.join('.')} ${issue.message}`,
    );
    throw new Error(`Atrium cannot start. Fix these settings:\n${problems.join('\n')}`);
  }
  const values = result.data;
  let model: ModelSettings | undefined;
  if (values.ATRIUM_MODEL_PROVIDER && values.ATRIUM_MODEL) {
    const apiKey =
      values.ATRIUM_MODEL_PROVIDER === 'anthropic'
        ? values.ANTHROPIC_API_KEY
        : values.OPENAI_API_KEY;
    model = {
      provider: values.ATRIUM_MODEL_PROVIDER,
      id: values.ATRIUM_MODEL,
      ...(values.ATRIUM_MODEL_BASE_URL ? { baseURL: values.ATRIUM_MODEL_BASE_URL } : {}),
      ...(apiKey ? { apiKey } : {}),
    };
  }
  const serverName = values.ATRIUM_SERVER_NAME && checkServerName(values.ATRIUM_SERVER_NAME);
  return {
    database: values.ATRIUM_DATABASE,
    ...(values.ATRIUM_ENCRYPTION_KEY ? { encryptionKey: values.ATRIUM_ENCRYPTION_KEY.trim() } : {}),
    ...(values.ATRIUM_DATABASE === ':memory:'
      ? {}
      : {
          keyFile: values.ATRIUM_KEY_FILE ?? join(dirname(values.ATRIUM_DATABASE), 'atrium.key'),
        }),
    host: values.ATRIUM_HOST,
    port: values.ATRIUM_PORT,
    modelTimeoutMs: values.ATRIUM_MODEL_TIMEOUT * 1_000,
    updateCheck: values.ATRIUM_UPDATE_CHECK !== 'off',
    ...(values.ATRIUM_HOST_PORT ? { browserPort: values.ATRIUM_HOST_PORT } : {}),
    ...(values.ATRIUM_ADMIN_TOKEN ? { adminToken: values.ATRIUM_ADMIN_TOKEN } : {}),
    clientPolicy: {
      clientHosts: values.ATRIUM_OAUTH_CLIENT_HOSTS,
      redirectDomains: values.ATRIUM_OAUTH_REDIRECT_DOMAINS,
    },
    environment: {
      ...(serverName && 'name' in serverName ? { serverName: serverName.name } : {}),
      ...(values.ATRIUM_PUBLIC_URL ? { publicUrl: publicOrigin(values.ATRIUM_PUBLIC_URL) } : {}),
      ...(model ? { model } : {}),
    },
  };
}
