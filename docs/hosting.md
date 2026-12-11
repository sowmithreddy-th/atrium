# Running Atrium for families

`packages/cloudflare/src/hosted` runs many families' Atriums on one domain, so a family needs no
Cloudflare account, no Docker and no model key of their own:

- `https://<domain>/` is the front page. A family picks a name, passes the robot check, and is sent
  to `https://<name>.<domain>/setup` with their setup code already filled in.
- `https://<name>.<domain>` is that family's whole Atrium: the same server as everywhere else, in its
  own Durable Object (`FamilyAtrium`, `idFromName(<name>)`), with its own SQLite database and its own
  encryption key in KV (`family:<name>`). Families share only the code and the model's bill.
- The service pays for the model (`HOSTED_MODEL`, default `gpt-5.4-mini`) with a fair-use limit of
  `HOSTED_MONTHLY_FACTS` facts a family a month (default 3,000). Past it, saving is refused with a
  sentence saying when it starts again; reading goes on, matching by words.
- One internet address may start `HOSTED_SIGNUPS_PER_DAY` Atriums a day (default 3). Only a hash of
  the address is kept.
- The administrator can delete the whole Atrium from its administration page by typing its name. The
  database, the count and the key go; only a mark stays, so the name is never given to anyone else and
  a link or a connected assistant from before can never reach someone else's memories.
- Names: 3 to 30 letters, numbers and single dashes; names such as `www`, `api`, `admin` and
  `support` are kept for the service (`hosted/names.ts`).

## Try it on this computer

```sh
cd packages/cloudflare
pnpm hosted:dev
```

Open http://localhost:8788. Family pages are at `http://<name>.localhost:8788`. Saving a fact needs a
model: set `OPENAI_API_KEY` in `.dev.vars`, or `HOSTED_MODEL_BASE_URL` to a model on this computer.

## Before launching

1. Buy the domain on Cloudflare and set `HOSTED_DOMAIN` in `wrangler.hosted.jsonc`; uncomment its two
   routes (the domain itself, and `*.<domain>/*` for the families).
2. The Workers Paid plan ($5 a month): the free plan's daily limits fit one family, not many.
3. A model key with a monthly spending limit, only for this service:
   `wrangler secret put OPENAI_API_KEY -c wrangler.hosted.jsonc`.
4. A Turnstile widget for the domain: `TURNSTILE_SITE_KEY` in the vars, and
   `wrangler secret put TURNSTILE_SECRET -c wrangler.hosted.jsonc`.
5. **Photos stay off** until uploaded pictures are checked against known child-abuse images, which
   the service is responsible for once it keeps them. Cloudflare's free CSAM Scanning Tool checks
   only images as they enter Cloudflare's cache, and members' photos are private and never cached,
   so it does not see them as built. Before setting `HOSTED_PHOTOS` to `on`: either serve photos
   through a cached path the tool scans (check it on the real account), or check each upload with a
   hash-matching service such as Microsoft PhotoDNA or Thorn's Safer; and publish an address for
   reporting a picture. Each family's administrator can already take a photo down.
6. A privacy policy and terms, since the service keeps families' memories: set `HOSTED_PRIVACY_URL`
   and `HOSTED_TERMS_URL`, and the front page asks people to agree to them.
7. `pnpm hosted:deploy` from `packages/cloudflare`. Each release is deployed the same way; every
   family's Atrium runs the new version on its next request.
