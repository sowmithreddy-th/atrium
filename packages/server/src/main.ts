#!/usr/bin/env node
import { createRequire } from 'node:module';
import Anthropic from '@anthropic-ai/sdk';
import { createAtrium } from '@atrium-ai/core';
import { type ClassifierModel, createFilter, MemoryVerdictCache } from '@atrium-ai/filter';
import { anthropicModel } from '@atrium-ai/filter/anthropic';
import { openAIModel } from '@atrium-ai/filter/openai';
import { SqliteStore } from '@atrium-ai/store-sqlite';
import { serve } from '@hono/node-server';
import OpenAI from 'openai';
import { createApp } from './app.js';
import { type Config, loadConfig } from './config.js';

const VERSION = (createRequire(import.meta.url)('../package.json') as { version: string }).version;

function createModel(model: Config['model']): ClassifierModel {
  if (model.provider === 'anthropic') {
    return anthropicModel({ client: new Anthropic({ apiKey: model.apiKey }), model: model.id });
  }
  // A server of your own, such as Ollama, may need no key; the client library insists on one.
  const client = new OpenAI({ apiKey: model.apiKey ?? 'none', baseURL: model.baseURL });
  return openAIModel({ client, model: model.id });
}

function main() {
  const config = loadConfig();
  const store = SqliteStore.open(config.database);
  const atrium = createAtrium({
    store,
    placer: createFilter({ model: createModel(config.model), cache: new MemoryVerdictCache() }),
    serverName: config.serverName,
  });
  const app = createApp({
    atrium,
    adminToken: config.adminToken,
    version: VERSION,
    publicUrl: config.publicUrl,
    clientPolicy: config.clientPolicy,
  });

  const server = serve({ fetch: app.fetch, hostname: config.host, port: config.port }, (info) => {
    console.log(
      `Atrium is listening on http://${info.address}:${info.port} as ${atrium.serverName}`,
    );
  });

  const stop = () => {
    server.close(() => {
      store.close();
      process.exit(0);
    });
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
