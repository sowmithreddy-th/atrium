import { type AtriumStore, parsePersonId } from '@atrium-ai/core';

/** The language model the filter uses. */
export interface ModelSettings {
  readonly provider: 'anthropic' | 'openai';
  readonly id: string;
  /** An OpenAI-compatible server of your own, such as Ollama. */
  readonly baseURL?: string | undefined;
  /** Never logged, shown or returned. */
  readonly apiKey?: string | undefined;
}

/**
 * The settings a server needs to run. Each comes from the environment if it is set there, and is
 * then fixed; otherwise from what the setup and administration pages saved in the database.
 */
export interface ServerSettings {
  readonly serverName?: string | undefined;
  readonly publicUrl?: string | undefined;
  readonly model?: ModelSettings | undefined;
  /** Which settings come from the environment, so the pages cannot change them. */
  readonly fixed: {
    readonly serverName: boolean;
    readonly publicUrl: boolean;
    readonly model: boolean;
  };
}

/** Settings given in the environment, as `loadConfig` reads them. */
export interface EnvironmentSettings {
  readonly serverName?: string | undefined;
  readonly publicUrl?: string | undefined;
  readonly model?: ModelSettings | undefined;
}

/** The model the setup page proposes, and uses when the model field is left empty. */
export const RECOMMENDED_MODEL = { provider: 'openai', id: 'gpt-5.4-mini' } as const;

const NAMES = {
  serverName: 'server_name',
  publicUrl: 'public_url',
  provider: 'model_provider',
  model: 'model',
  baseURL: 'model_base_url',
  apiKey: 'model_api_key',
} as const;

export async function readSettings(
  store: AtriumStore,
  environment: EnvironmentSettings,
): Promise<ServerSettings> {
  const saved = await store.getSettings();
  const provider = saved[NAMES.provider];
  const savedModel: ModelSettings | undefined =
    (provider === 'openai' || provider === 'anthropic') && saved[NAMES.model]
      ? {
          provider,
          id: saved[NAMES.model] as string,
          baseURL: saved[NAMES.baseURL],
          apiKey: saved[NAMES.apiKey],
        }
      : undefined;
  return {
    serverName: environment.serverName ?? saved[NAMES.serverName],
    publicUrl: environment.publicUrl ?? saved[NAMES.publicUrl],
    model: environment.model ?? savedModel,
    fixed: {
      serverName: environment.serverName !== undefined,
      publicUrl: environment.publicUrl !== undefined,
      model: environment.model !== undefined,
    },
  };
}

export async function saveSettings(
  store: AtriumStore,
  changes: {
    serverName?: string;
    publicUrl?: string | null;
    model?: ModelSettings;
  },
): Promise<void> {
  const values: Record<string, string | null> = {};
  if (changes.serverName !== undefined) {
    values[NAMES.serverName] = changes.serverName;
  }
  if (changes.publicUrl !== undefined) {
    values[NAMES.publicUrl] = changes.publicUrl;
  }
  if (changes.model) {
    values[NAMES.provider] = changes.model.provider;
    values[NAMES.model] = changes.model.id;
    values[NAMES.baseURL] = changes.model.baseURL ?? null;
    values[NAMES.apiKey] = changes.model.apiKey ?? null;
  }
  await store.putSettings(values);
}

/** A server name as member addresses use it, or a sentence saying what is wrong. */
export function checkServerName(input: string): { name: string } | { problem: string } {
  const value = input.trim().toLowerCase();
  if (!value) {
    return { problem: 'Give the server a name.' };
  }
  try {
    return { name: parsePersonId(`x@${value}`).server };
  } catch {
    return {
      problem:
        'Use lowercase letters, numbers and dashes, with dots between parts, such as smith-family or family.example.com.',
    };
  }
}

/** `https://host[:port]` with no path, or http on localhost. Undefined if not acceptable. */
export function publicOrigin(value: string): string | undefined {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return undefined;
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  const plain = (url.pathname === '/' || url.pathname === '') && !url.search && !url.hash;
  return plain &&
    !url.username &&
    (url.protocol === 'https:' || (url.protocol === 'http:' && local))
    ? url.origin
    : undefined;
}

/**
 * Reads the model fields of a form. An empty model name means the recommended model for OpenAI.
 * An empty key keeps `previous`'s key when the provider and server are unchanged.
 */
export function readModelForm(
  form: Record<string, string>,
  previous?: ModelSettings,
): { model: ModelSettings } | { problem: string } {
  const choice = form.provider ?? '';
  if (choice !== 'openai' && choice !== 'anthropic' && choice !== 'own') {
    return { problem: 'Choose who provides the model.' };
  }
  const provider = choice === 'anthropic' ? 'anthropic' : 'openai';
  const baseURL = choice === 'own' ? (form.baseUrl ?? '').trim() : '';
  if (choice === 'own') {
    try {
      const url = new URL(baseURL);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new TypeError();
      }
    } catch {
      return { problem: 'Give your model server’s address, such as http://localhost:11434/v1.' };
    }
  }
  let id = (form.model ?? '').trim();
  if (!id && choice === 'openai') {
    id = RECOMMENDED_MODEL.id;
  }
  // A server of your own may be left without a name: the check asks it which models it has.
  if ((!id && choice !== 'own') || id.length > 200) {
    return {
      problem:
        choice === 'anthropic'
          ? 'Give the name of the Anthropic model, such as claude-haiku-5-5.'
          : 'That model name is too long.',
    };
  }
  let apiKey = (form.apiKey ?? '').trim() || undefined;
  const sameProvider =
    previous !== undefined &&
    previous.provider === provider &&
    (previous.baseURL ?? '') === baseURL;
  if (!apiKey && sameProvider) {
    apiKey = previous.apiKey;
  }
  if (!apiKey && choice !== 'own') {
    return {
      problem: `Paste your ${provider === 'openai' ? 'OpenAI' : 'Anthropic'} API key. Atrium uses it only to sort facts.`,
    };
  }
  return {
    model: { provider, id, ...(baseURL ? { baseURL } : {}), ...(apiKey ? { apiKey } : {}) },
  };
}

/** What the pages say about a model. Never includes the key. */
export function describeModel(model: ModelSettings): string {
  if (model.baseURL) {
    return `${model.id} on your own server at ${model.baseURL}`;
  }
  return `${model.id} from ${model.provider === 'openai' ? 'OpenAI' : 'Anthropic'}`;
}
