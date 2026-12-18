import Anthropic from '@anthropic-ai/sdk';
import { type ClassifierModel, createFilter, MemoryVerdictCache } from '@clonaar/filter';
import { anthropicModel } from '@clonaar/filter/anthropic';
import { openAIModel } from '@clonaar/filter/openai';
import OpenAI from 'openai';
import { isLocalModel, type ModelSettings } from './settings.js';

/** How long the filter waits for the model when nothing else is set: `CLONAAR_MODEL_TIMEOUT`. */
export const DEFAULT_MODEL_TIMEOUT = 60_000;

export function createModel(
  model: ModelSettings,
  options: { maxRetries?: number } = {},
): ClassifierModel {
  if (model.provider === 'anthropic') {
    const client = new Anthropic({ apiKey: model.apiKey, ...options });
    return anthropicModel({ client, model: model.id });
  }
  // A server of your own, such as Ollama, may need no key; the client library insists on one.
  const client = new OpenAI({ apiKey: model.apiKey ?? 'none', baseURL: model.baseURL, ...options });
  return openAIModel({ client, model: model.id });
}

/** For the check: one try, so a wrong address is reported at once. */
const createOnce = (model: ModelSettings) => createModel(model, { maxRetries: 0 });

/** The filter for a model, as the server uses it. */
export function createPlacer(model: ModelSettings, timeoutMs = DEFAULT_MODEL_TIMEOUT) {
  return createFilter({ model: createModel(model), cache: new MemoryVerdictCache(), timeoutMs });
}

/** What checking a model found: a problem to show, or the model to save. */
export type ModelCheck =
  | {
      readonly problem: string;
      /** The models a server of your own has, offered to choose from. */
      readonly choices?: readonly string[];
    }
  | {
      readonly model: ModelSettings;
      /**
       * It answered, but too slowly for the wait Clonaar Memory gives it: facts saved at once would run out
       * of time and be kept private. Set when a one-word check took 5 seconds or more and the wait is
       * under 10 minutes; a laptop processor takes 10 to 20 seconds a fact.
       */
      readonly slow?: true;
    };

/** A one-word check this slow means facts will be much slower. */
const SLOW_CHECK_MS = 5_000;
/** A wait this long is the one the guide gives for a model without a graphics card. */
const LONG_WAIT_MS = 600_000;

/**
 * Sends the model one tiny request, so a wrong key or model name is caught when it is entered
 * rather than by every fact staying private. For a server of your own with no model named, it asks
 * the server which models it has: one is used, several are listed to choose from.
 */
export async function checkModel(
  model: ModelSettings,
  options: {
    timeoutMs?: number;
    create?: (model: ModelSettings) => ClassifierModel;
    listModels?: (model: ModelSettings) => Promise<string[]>;
    /** How long a one-word check may take before the model counts as slow. */
    slowMs?: number;
  } = {},
): Promise<ModelCheck> {
  // The same wait as the filter's: a local model may first have to be loaded from disk.
  const {
    timeoutMs = DEFAULT_MODEL_TIMEOUT,
    create = createOnce,
    listModels = modelsOn,
    slowMs = SLOW_CHECK_MS,
  } = options;
  let chosen = model;
  if (model.baseURL && !model.id) {
    let names: string[];
    try {
      names = await listModels(model);
    } catch (error) {
      return {
        problem:
          statusOf(error) === 404
            ? 'Your model server does not list its models. Type the name of the one to use under Model.'
            : withDockerTip(describeModelError(error, timeoutMs), model),
      };
    }
    const [only] = names;
    if (!only) {
      return { problem: NO_MODELS };
    }
    if (names.length > 1) {
      return {
        problem: isLocalModel(model.baseURL)
          ? 'Your model server has several models. Choose one under Model.'
          : 'This provider has several models. Choose one under Model.',
        choices: names,
      };
    }
    chosen = { ...model, id: only };
  }
  const started = Date.now();
  try {
    await create(chosen).complete({
      system: 'Reply with the JSON object {"ok": true} and nothing else.',
      user: 'Check.',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const problem = withDockerTip(describeModelError(error, timeoutMs), chosen);
    // A name the server does not know: say which names it does know.
    if (chosen.baseURL && statusOf(error) === 404) {
      const names = await listModels(chosen).catch(() => undefined);
      if (names) {
        return names.length
          ? {
              problem: `Your model server has no model called ${chosen.id}. Choose one of the models it has under Model.`,
              choices: names,
            }
          : { problem: NO_MODELS };
      }
    }
    return { problem };
  }
  const slow = Date.now() - started >= slowMs && timeoutMs < LONG_WAIT_MS;
  return slow ? { model: chosen, slow: true } : { model: chosen };
}

/**
 * Inside Docker, localhost is the container itself, not the computer running the model: the most
 * common reason a model on the same computer cannot be reached.
 */
function withDockerTip(problem: string, model: ModelSettings): string {
  const host = model.baseURL ? new URL(model.baseURL).hostname : '';
  const local = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  return local && problem.startsWith('Clonaar Memory could not reach')
    ? `${problem} If Clonaar Memory runs in Docker, localhost is Clonaar Memory’s own container: use http://host.docker.internal:11434/v1 instead.`
    : problem;
}

const NO_MODELS =
  'Your model server has no models yet. Download one first, such as with: ollama pull qwen3:4b-instruct-2507-q4_K_M';

/** The models an OpenAI-compatible server offers, such as Ollama's, from its /models list. */
async function modelsOn(model: ModelSettings): Promise<string[]> {
  const url = `${(model.baseURL ?? '').replace(/\/+$/, '')}/models`;
  const response = await fetch(url, {
    headers: model.apiKey ? { authorization: `Bearer ${model.apiKey}` } : {},
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw Object.assign(new Error('The model server refused the list of models.'), {
      status: response.status,
    });
  }
  const body = (await response.json()) as { data?: { id?: unknown }[] };
  return (body.data ?? []).flatMap((item) => (typeof item.id === 'string' ? [item.id] : []));
}

function statusOf(error: unknown): unknown {
  return typeof error === 'object' && error !== null && 'status' in error
    ? (error as { status: unknown }).status
    : undefined;
}

/**
 * Why a model request failed, in words for the person setting it up. The provider's own message
 * is never shown: some repeat part of the key.
 */
export function describeModelError(error: unknown, timeoutMs = DEFAULT_MODEL_TIMEOUT): string {
  const status = statusOf(error);
  if (status === 401 || status === 403) {
    return 'The provider did not accept the API key. Check that it is copied whole and still active.';
  }
  if (status === 404) {
    return 'The provider does not know that model. Check its name.';
  }
  if (status === 429 || status === 402) {
    return 'The provider refused for now: the account may be out of credit, or busy. Check it, then try again.';
  }
  if (
    error instanceof OpenAI.APIConnectionTimeoutError ||
    error instanceof Anthropic.APIConnectionTimeoutError ||
    error instanceof OpenAI.APIUserAbortError ||
    error instanceof Anthropic.APIUserAbortError ||
    (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError'))
  ) {
    return `The model did not answer within ${Math.round(timeoutMs / 1_000)} seconds. Try again, or check its address. A model running on a processor without a graphics card can need longer: set CLONAAR_MODEL_TIMEOUT.`;
  }
  if (
    error instanceof OpenAI.APIConnectionError ||
    error instanceof Anthropic.APIConnectionError ||
    (error instanceof TypeError && /fetch/i.test(error.message))
  ) {
    return 'Clonaar Memory could not reach the model’s server. Check the address and that it is running.';
  }
  if (typeof status === 'number') {
    return `The provider answered with an error (${status}). Check the model and key, then try again.`;
  }
  return 'The model could not be used. Check the provider, model and key, then try again.';
}
