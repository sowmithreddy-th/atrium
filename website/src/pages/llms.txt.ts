import type { APIRoute } from 'astro';
import { llmsIndex } from '../llms';

export const GET: APIRoute = async () =>
  new Response(await llmsIndex(), { headers: { 'content-type': 'text/plain; charset=utf-8' } });
