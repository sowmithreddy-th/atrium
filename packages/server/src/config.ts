import { z } from 'zod';
import {
  type ClientPolicy,
  DEFAULT_CLIENT_HOSTS,
  DEFAULT_REDIRECT_DOMAINS,
  parseNamedHosts,
} from './oauth/policy.js';

/** `https://host[:port]` with no path, or http on localhost. Undefined if not acceptable. */
function publicOrigin(value: string): string | undefined {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  const plain = (url.pathname === '/' || url.pathname === '') && !url.search && !url.hash;
  return plain && (url.protocol === 'https:' || (url.protocol === 'http:' && local))
    ? url.origin
    : undefined;
}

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

function required(message: string, minLength = 1) {
  return z.string({ error: message }).min(minLength, message);
}

const schema = z.object({
  ATRIUM_SERVER_NAME: required(
    'is required: the host name after the @ in member addresses, such as family.example',
  ),
  ATRIUM_ADMIN_TOKEN: required(
    'is required and must be at least 32 characters (try `openssl rand -hex 32`)',
    32,
  ),
  ATRIUM_DATABASE: z.string().min(1).default('atrium.db'),
  ATRIUM_HOST: z.string().min(1).default('127.0.0.1'),
  ATRIUM_PORT: z.coerce.number().int().min(0).max(65_535).default(8080),
  ATRIUM_MODEL_PROVIDER: z.enum(['anthropic', 'openai'], {
    error: 'must be "anthropic" or "openai"',
  }),
  ATRIUM_MODEL: required('is required: the model id the filter uses'),
  ATRIUM_MODEL_BASE_URL: z.url().optional(),
  ATRIUM_PUBLIC_URL: z
    .url({ error: 'must be a URL such as https://atrium.example' })
    .optional()
    .refine((value) => value === undefined || publicOrigin(value) !== undefined, {
      error:
        'must be an https origin with no path, such as https://atrium.example (http is allowed only for localhost)',
    }),
  ATRIUM_OAUTH_CLIENT_HOSTS: namedHosts(DEFAULT_CLIENT_HOSTS),
  ATRIUM_OAUTH_REDIRECT_DOMAINS: namedHosts(DEFAULT_REDIRECT_DOMAINS),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  OPENAI_API_KEY: z.string().min(1).optional(),
});

/** The provider's key is required, except for an OpenAI-compatible server of your own. */
const withKey = schema.superRefine((values, context) => {
  if (values.ATRIUM_MODEL_PROVIDER === 'anthropic' && !values.ANTHROPIC_API_KEY) {
    context.addIssue({
      code: 'custom',
      path: ['ANTHROPIC_API_KEY'],
      message: 'is required when ATRIUM_MODEL_PROVIDER is anthropic',
    });
  }
  if (
    values.ATRIUM_MODEL_PROVIDER === 'openai' &&
    !values.ATRIUM_MODEL_BASE_URL &&
    !values.OPENAI_API_KEY
  ) {
    context.addIssue({
      code: 'custom',
      path: ['OPENAI_API_KEY'],
      message:
        'is required when ATRIUM_MODEL_PROVIDER is openai, unless ATRIUM_MODEL_BASE_URL is set',
    });
  }
});

export interface Config {
  readonly serverName: string;
  readonly adminToken: string;
  readonly database: string;
  readonly host: string;
  readonly port: number;
  /** The public origin; when set, assistants can connect by signing in. */
  readonly publicUrl?: string | undefined;
  readonly clientPolicy: ClientPolicy;
  readonly model: {
    readonly provider: 'anthropic' | 'openai';
    readonly id: string;
    readonly baseURL?: string;
    /** Never logged or returned. */
    readonly apiKey?: string;
  };
}

/** Reads the configuration from environment variables, or throws listing every problem. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = withKey.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `  ${issue.path.join('.')} ${issue.message}`,
    );
    throw new Error(`Atrium cannot start. Fix these settings:\n${problems.join('\n')}`);
  }
  const values = result.data;
  const apiKey =
    values.ATRIUM_MODEL_PROVIDER === 'anthropic' ? values.ANTHROPIC_API_KEY : values.OPENAI_API_KEY;
  return {
    serverName: values.ATRIUM_SERVER_NAME,
    adminToken: values.ATRIUM_ADMIN_TOKEN,
    database: values.ATRIUM_DATABASE,
    host: values.ATRIUM_HOST,
    port: values.ATRIUM_PORT,
    ...(values.ATRIUM_PUBLIC_URL ? { publicUrl: publicOrigin(values.ATRIUM_PUBLIC_URL) } : {}),
    clientPolicy: {
      clientHosts: values.ATRIUM_OAUTH_CLIENT_HOSTS,
      redirectDomains: values.ATRIUM_OAUTH_REDIRECT_DOMAINS,
    },
    model: {
      provider: values.ATRIUM_MODEL_PROVIDER,
      id: values.ATRIUM_MODEL,
      ...(values.ATRIUM_MODEL_BASE_URL ? { baseURL: values.ATRIUM_MODEL_BASE_URL } : {}),
      ...(apiKey ? { apiKey } : {}),
    },
  };
}
