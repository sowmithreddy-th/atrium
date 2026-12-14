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
  CLONAAR_SERVER_NAME: optional(z.string()).refine(
    (value) => value === undefined || 'name' in checkServerName(value),
    { error: 'must be a host name such as family.example' },
  ),
  CLONAAR_ADMIN_TOKEN: optional(
    z.string().min(32, 'must be at least 32 characters (try `openssl rand -hex 32`)'),
  ),
  CLONAAR_DATABASE: z.string().min(1).default('clonaar-memory.db'),
  CLONAAR_ENCRYPTION_KEY: optional(z.string()).refine(
    (value) => value === undefined || Buffer.from(value, 'base64').length === 32,
    { error: 'must be 32 bytes written as base64 (try `openssl rand -base64 32`)' },
  ),
  CLONAAR_KEY_FILE: optional(z.string().min(1)),
  CLONAAR_HOST: z.string().min(1).default('127.0.0.1'),
  CLONAAR_PORT: z.coerce.number().int().min(0).max(65_535).default(8080),
  CLONAAR_HOST_PORT: optional(z.coerce.number().int().min(1).max(65_535)),
  CLONAAR_MODEL_PROVIDER: optional(
    z.enum(['anthropic', 'openai'], { error: 'must be "anthropic" or "openai"' }),
  ),
  CLONAAR_MODEL: optional(z.string()),
  CLONAAR_MODEL_BASE_URL: optional(z.url()),
  CLONAAR_MODEL_TIMEOUT: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.coerce
      .number({ error: 'must be a number of seconds' })
      .int({ error: 'must be a whole number of seconds' })
      .min(5, 'must be at least 5 seconds')
      .max(3_600, 'must be at most 3600 seconds (an hour)')
      .default(60),
  ),
  CLONAAR_PUBLIC_URL: optional(
    z.url({ error: 'must be a URL such as https://clonaar.example' }),
  ).refine((value) => value === undefined || publicOrigin(value) !== undefined, {
    error:
      'must be an https origin with no path, such as https://clonaar.example (http is allowed only for localhost)',
  }),
  CLONAAR_UPDATE_CHECK: optional(z.enum(['on', 'off'], { error: 'must be "on" or "off"' })),
  CLONAAR_OAUTH_CLIENT_HOSTS: namedHosts(DEFAULT_CLIENT_HOSTS),
  CLONAAR_OAUTH_REDIRECT_DOMAINS: namedHosts(DEFAULT_REDIRECT_DOMAINS),
  ANTHROPIC_API_KEY: optional(z.string()),
  OPENAI_API_KEY: optional(z.string()),
});

/**
 * The model is set in the environment as a whole or not at all: once `CLONAAR_MODEL_PROVIDER` is
 * set, the rest it needs must be too.
 */
const withModel = schema.superRefine((values, context) => {
  const provider = values.CLONAAR_MODEL_PROVIDER;
  if (provider === undefined) {
    if (values.CLONAAR_MODEL !== undefined || values.CLONAAR_MODEL_BASE_URL !== undefined) {
      context.addIssue({
        code: 'custom',
        path: ['CLONAAR_MODEL_PROVIDER'],
        message: 'is required when CLONAAR_MODEL or CLONAAR_MODEL_BASE_URL is set',
      });
    }
    return;
  }
  if (values.CLONAAR_MODEL === undefined) {
    context.addIssue({
      code: 'custom',
      path: ['CLONAAR_MODEL'],
      message: 'is required when CLONAAR_MODEL_PROVIDER is set: the model id the filter uses',
    });
  }
  if (provider === 'anthropic' && !values.ANTHROPIC_API_KEY) {
    context.addIssue({
      code: 'custom',
      path: ['ANTHROPIC_API_KEY'],
      message: 'is required when CLONAAR_MODEL_PROVIDER is anthropic',
    });
  }
  if (provider === 'openai' && !values.CLONAAR_MODEL_BASE_URL && !values.OPENAI_API_KEY) {
    context.addIssue({
      code: 'custom',
      path: ['OPENAI_API_KEY'],
      message:
        'is required when CLONAAR_MODEL_PROVIDER is openai, unless CLONAAR_MODEL_BASE_URL is set',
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
   * Whether the daily check for a newer version may run. Off only when `CLONAAR_UPDATE_CHECK=off`;
   * otherwise the administration page turns it on or off.
   */
  readonly updateCheck: boolean;
  /** Settings fixed by the environment. Whatever is missing is asked for by the setup page. */
  readonly environment: EnvironmentSettings;
}

/**
 * Clonaar Memory was called Atrium, and its settings began with `ATRIUM_`. A server set up then keeps
 * working: each old setting counts wherever its new name is not set.
 */
export function withOldNames(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const named: NodeJS.ProcessEnv = { ...env };
  for (const [name, value] of Object.entries(env)) {
    if (name.startsWith('ATRIUM_')) {
      const current = `CLONAAR_${name.slice('ATRIUM_'.length)}`;
      if (named[current] === undefined) named[current] = value;
    }
  }
  return named;
}

/**
 * Reads the configuration from environment variables, or throws listing every problem. Nothing is
 * required: a server started with no settings asks for them on its setup page.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = withModel.safeParse(withOldNames(env));
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `  ${issue.path.join('.')} ${issue.message}`,
    );
    throw new Error(`Clonaar Memory cannot start. Fix these settings:\n${problems.join('\n')}`);
  }
  const values = result.data;
  let model: ModelSettings | undefined;
  if (values.CLONAAR_MODEL_PROVIDER && values.CLONAAR_MODEL) {
    const apiKey =
      values.CLONAAR_MODEL_PROVIDER === 'anthropic'
        ? values.ANTHROPIC_API_KEY
        : values.OPENAI_API_KEY;
    model = {
      provider: values.CLONAAR_MODEL_PROVIDER,
      id: values.CLONAAR_MODEL,
      ...(values.CLONAAR_MODEL_BASE_URL ? { baseURL: values.CLONAAR_MODEL_BASE_URL } : {}),
      ...(apiKey ? { apiKey } : {}),
    };
  }
  const serverName = values.CLONAAR_SERVER_NAME && checkServerName(values.CLONAAR_SERVER_NAME);
  return {
    database: values.CLONAAR_DATABASE,
    ...(values.CLONAAR_ENCRYPTION_KEY
      ? { encryptionKey: values.CLONAAR_ENCRYPTION_KEY.trim() }
      : {}),
    ...(values.CLONAAR_DATABASE === ':memory:'
      ? {}
      : {
          keyFile:
            values.CLONAAR_KEY_FILE ?? join(dirname(values.CLONAAR_DATABASE), 'clonaar-memory.key'),
        }),
    host: values.CLONAAR_HOST,
    port: values.CLONAAR_PORT,
    modelTimeoutMs: values.CLONAAR_MODEL_TIMEOUT * 1_000,
    updateCheck: values.CLONAAR_UPDATE_CHECK !== 'off',
    ...(values.CLONAAR_HOST_PORT ? { browserPort: values.CLONAAR_HOST_PORT } : {}),
    ...(values.CLONAAR_ADMIN_TOKEN ? { adminToken: values.CLONAAR_ADMIN_TOKEN } : {}),
    clientPolicy: {
      clientHosts: values.CLONAAR_OAUTH_CLIENT_HOSTS,
      redirectDomains: values.CLONAAR_OAUTH_REDIRECT_DOMAINS,
    },
    environment: {
      ...(serverName && 'name' in serverName ? { serverName: serverName.name } : {}),
      ...(values.CLONAAR_PUBLIC_URL ? { publicUrl: publicOrigin(values.CLONAAR_PUBLIC_URL) } : {}),
      ...(model ? { model } : {}),
    },
  };
}
