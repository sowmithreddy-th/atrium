# Running Atrium for families and friends

`packages/cloudflare/src/hosted` runs many groups' Atriums on one domain, so nobody needs a
Cloudflare account, Docker or a model key of their own:

- **One account per person** at `https://<domain>/`: a name, a username and a password, for every
  Atrium they are in, as one Slack account opens many workspaces. The username follows the same
  rules as in every Atrium (lowercase letters, numbers, dots and underscores, up to 30) and is
  unique across the service: each account is its own Durable Object (`HostedAccount`,
  `idFromName(<username>)`), so only one can ever hold a username, and a deleted account's username
  is never given out again. A recovery key is shown once at sign-up; it is the only way back after a
  forgotten password.
- **The account holds a password for each Atrium**: a long random password key, which opens that
  Atrium's lock on the person's private memories as a typed password would. It is stored locked with
  the account's own key, which is stored only locked by the person's password (derived in their
  browser), their recovery key and each signed-in browser's session token (kept as a hash). The
  service alone opens none of them (`hosted/account.ts`).
- **Signing in to an Atrium** goes through the account: the Atrium sends the browser to
  `/continue?group=<name>`, the account hands it a one-time code, and `<name>.<domain>/account/continue`
  signs it in. Passwords, recovery keys and assistants' sign-ins all go the same way (the server's
  `hosted-accounts.ts`).
- **Starting an Atrium**: a signed-in person picks a name; they become its administrator. **Joining**:
  the administrator makes a link, with nothing to type, and sends it; whoever opens it signs in or
  makes an account and joins with their own name and username.
- `https://<name>.<domain>` is that group's whole Atrium: the same server as everywhere else, in its
  own Durable Object (`FamilyAtrium`, `idFromName(<name>)`), with its own SQLite database and its own
  encryption key in KV (`family:<name>`). Groups share only the code and the model's bill.
- The service pays for the model (`HOSTED_MODEL`, default `gpt-5.4-mini`) with a fair-use limit of
  `HOSTED_MONTHLY_FACTS` facts a group a month (default 3,000). Past it, saving is refused with a
  sentence saying when it starts again; reading goes on, matching by words.
- One internet address may make `HOSTED_SIGNUPS_PER_DAY` accounts, and start as many Atriums, a day
  (default 3 each). Only a hash of the address is kept.
- The administrator can delete the whole Atrium from its administration page by typing its name. The
  database, the count and the key go; only a mark stays, so the name is never given to anyone else and
  a link or a connected assistant from before can never reach someone else's memories. It leaves each
  member's list of Atriums the next time they open it.
- An account can be deleted once it is in no Atrium (the administrator removes a member).
- Names: 3 to 30 letters, numbers and single dashes; names such as `www`, `api`, `admin` and
  `support` are kept for the service (`hosted/names.ts`).

## Try it on this computer

```sh
cd packages/cloudflare
pnpm hosted:dev
```

Open http://localhost:8788 and make an account. Each group's pages are at `http://<name>.localhost:8788`. Saving a fact needs a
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
   and `HOSTED_TERMS_URL`, and the sign-up form asks people to agree to them.
7. `pnpm hosted:deploy` from `packages/cloudflare`. Each release is deployed the same way; every
   family's Atrium runs the new version on its next request.
