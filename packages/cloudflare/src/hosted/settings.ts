import { DEFAULT_MONTHLY_QUESTIONS } from './meter.js';
import type { Clients, Group, PersonHome, SignupLimit } from './objects.js';
import type { Service } from './pages.js';

/** The hosted service's settings; see wrangler.hosted.jsonc. */
export interface HostedEnv {
  /** Each person's home, `idFromName(<username>)`. */
  readonly HOMES: DurableObjectNamespace<PersonHome>;
  /** Each group, `idFromName(<name>)`. */
  readonly GROUPS: DurableObjectNamespace<Group>;
  /** The assistants that registered themselves, `idFromName('clients')`. */
  readonly CLIENTS: DurableObjectNamespace<Clients>;
  readonly SIGNUPS: DurableObjectNamespace<SignupLimit>;
  /** Each home's encryption key, under `home:<username>`, apart from its database. */
  readonly KEYS: KVNamespace;
  readonly HOSTED_DOMAIN: string;
  readonly HOSTED_NAME?: string;
  /** The model the service pays for; any OpenAI model id. */
  readonly HOSTED_MODEL?: string;
  /** For local testing: a model on this computer (Ollama, LM Studio) instead of OpenAI. */
  readonly HOSTED_MODEL_BASE_URL?: string;
  /** The service's own key (a Worker secret). */
  readonly OPENAI_API_KEY?: string;
  /** Facts each person may save a month. */
  readonly HOSTED_MONTHLY_FACTS?: string;
  /** Questions each person's home answers with the model a month; past it, by matching words. */
  readonly HOSTED_MONTHLY_QUESTIONS?: string;
  /** New accounts one internet address may make a day. */
  readonly HOSTED_SIGNUPS_PER_DAY?: string;
  /**
   * "on" lets members add a photo. Leave it off until uploaded pictures are checked for known
   * abuse images (docs/hosting.md): the service is responsible for every picture it keeps.
   */
  readonly HOSTED_PHOTOS?: string;
  readonly TURNSTILE_SITE_KEY?: string;
  readonly TURNSTILE_SECRET?: string;
  /** A long random secret that keys the sign-up limit's address hashes (a Worker secret). */
  readonly HOSTED_ADDRESS_SECRET?: string;
  readonly HOSTED_PRIVACY_URL?: string;
  readonly HOSTED_TERMS_URL?: string;
}

export const DEFAULT_MODEL = 'gpt-5.4-mini';
export const DEFAULT_MONTHLY_FACTS = 200;

export function serviceOf(env: HostedEnv): Service {
  return {
    name: env.HOSTED_NAME?.trim() || 'Clonaar Memory',
    domain: env.HOSTED_DOMAIN.trim().toLowerCase(),
    robotCheck: env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET ? env.TURNSTILE_SITE_KEY : undefined,
    privacyUrl: env.HOSTED_PRIVACY_URL || undefined,
    termsUrl: env.HOSTED_TERMS_URL || undefined,
    monthlyFacts: count(env.HOSTED_MONTHLY_FACTS, DEFAULT_MONTHLY_FACTS),
    monthlyQuestions: count(env.HOSTED_MONTHLY_QUESTIONS, DEFAULT_MONTHLY_QUESTIONS),
  };
}

/** A whole number from a setting, or the default when it is missing or not a positive number. */
export function count(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}
