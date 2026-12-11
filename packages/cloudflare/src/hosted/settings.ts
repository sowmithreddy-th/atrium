import type { FamilyAtrium, HostedAccount, SignupLimit } from './family.js';
import type { Service } from './pages.js';

/** The hosted service's settings; see wrangler.hosted.jsonc. */
export interface HostedEnv {
  readonly FAMILIES: DurableObjectNamespace<FamilyAtrium>;
  readonly SIGNUPS: DurableObjectNamespace<SignupLimit>;
  /** One account per person, `idFromName(<username>)`. */
  readonly ACCOUNTS: DurableObjectNamespace<HostedAccount>;
  /** Each family's encryption key, under `family:<name>`, apart from its database. */
  readonly KEYS: KVNamespace;
  readonly HOSTED_DOMAIN: string;
  readonly HOSTED_NAME?: string;
  /** The model the service pays for; any OpenAI model id. */
  readonly HOSTED_MODEL?: string;
  /** For local testing: a model on this computer (Ollama, LM Studio) instead of OpenAI. */
  readonly HOSTED_MODEL_BASE_URL?: string;
  /** The service's own key (a Worker secret). */
  readonly OPENAI_API_KEY?: string;
  /** Facts a family may save each month. */
  readonly HOSTED_MONTHLY_FACTS?: string;
  /** New accounts, and new Atriums, one internet address may make a day. */
  readonly HOSTED_SIGNUPS_PER_DAY?: string;
  /**
   * "on" lets members add a photo. Leave it off until uploaded pictures are checked for known
   * abuse images (docs/hosting.md): the service is responsible for every picture it keeps.
   */
  readonly HOSTED_PHOTOS?: string;
  readonly TURNSTILE_SITE_KEY?: string;
  readonly TURNSTILE_SECRET?: string;
  readonly HOSTED_PRIVACY_URL?: string;
  readonly HOSTED_TERMS_URL?: string;
}

export const DEFAULT_MODEL = 'gpt-5.4-mini';
export const DEFAULT_MONTHLY_FACTS = 3_000;

export function serviceOf(env: HostedEnv): Service {
  return {
    name: env.HOSTED_NAME?.trim() || 'Atrium Cloud',
    domain: env.HOSTED_DOMAIN.trim().toLowerCase(),
    robotCheck: env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET ? env.TURNSTILE_SITE_KEY : undefined,
    privacyUrl: env.HOSTED_PRIVACY_URL || undefined,
    termsUrl: env.HOSTED_TERMS_URL || undefined,
    monthlyFacts: count(env.HOSTED_MONTHLY_FACTS, DEFAULT_MONTHLY_FACTS),
  };
}

/** A whole number from a setting, or the default when it is missing or not a positive number. */
export function count(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/** The service's own address, from a family's: the same scheme and port, without the name. */
export function apexOrigin(url: URL, domain: string): string {
  return `${url.protocol}//${domain}${url.port ? `:${url.port}` : ''}`;
}
