# Running Clonaar Memory for families and friends

`packages/cloudflare/src/hosted` runs Clonaar Memory on one domain for everyone, so nobody needs a
Cloudflare account, Docker or a model key of their own. Each person has their own Clonaar Memory, and
groups are only lists of who shares with whom.

- **One home per person** at `https://<domain>/`: a name, a username and a password. Their memories,
  their key and their connected assistants live in their own home (a Durable Object, `PersonHome`,
  `idFromName(<username>)`), with its own SQLite database and its own encryption key in KV
  (`home:<username>`). Usernames follow the same rules as in every server (lowercase letters,
  numbers, dots and underscores, up to 30) and are unique across the service, since only one home
  can have a name; a deleted account's username is never given out again. A recovery key is shown
  once at sign-up; it is the only way back after a forgotten password.
- **One address for every assistant**: `https://<domain>/mcp`. Every key, session, link and code
  names the home it belongs to (`<secret>~<username>`), so the service sends each request to the
  right home without looking anything up, and a mistyped or made-up secret opens nothing.
- **Groups are lists.** A group (`Group`, `idFromName(<name>)`, at `https://<domain>/g/<name>`) holds
  only its members, who its administrators are, its invitations, and whether each member shares with
  it. No memory is ever copied into a group. Group names are 1 to 63 lowercase letters, numbers and
  dashes; an ended group's name is never given out again.
- **Asking about someone** goes to their home, which checks with the groups, every time, that the two
  of you are in a group together where they share. A group that cannot be reached counts as no.
  Leaving a group, being removed, or turning sharing off for it stops the answers at once; nothing has
  to be deleted, since nothing was copied.
- **Joining**: a group has one invitation link, which everyone in it can see and send, as a WhatsApp
  group's link: one message to the family chat invites everyone. It works for 7 days; an administrator
  can make a new one, which ends the old one at once. Whoever opens it is told the group's name and who
  is in it, signs in or makes an account, and chooses whether to share. Members do not see whether
  other members share. A group holds up to 200 people.
- **Starting**: the first step on a new person's page is "Invite your family or friends": one press
  starts a group named for them and shows its link. A group's address is made from its name unless
  they choose one.
- **Leaving**: when the last administrator leaves, the member who joined earliest becomes the
  administrator; when the last person leaves, the group ends. An administrator can also end it.
- **Deleting an account** takes the person out of every group, then deletes their database and key;
  only a mark stays, so the username is never reused and an old link or connected assistant can never
  reach someone else's memories.
- The service pays for the model (`HOSTED_MODEL`, default `gpt-5.4-mini`) with a fair-use limit of
  `HOSTED_MONTHLY_FACTS` facts a person a month (default 200); past it, saving is refused with a
  sentence saying when it starts again. Questions are counted on their own,
  `HOSTED_MONTHLY_QUESTIONS` a person a month (default 1,000), and never use up saving; past it,
  asking goes on with the facts that share the most words with the question.
- One internet address may make `HOSTED_SIGNUPS_PER_DAY` accounts a day (default 3). Only a hash of
  the address is kept.

## Try it on this computer

```sh
cd packages/cloudflare
pnpm hosted:dev
```

Open http://localhost:8788 and make an account. Groups are at `http://localhost:8788/g/<name>`. Saving a fact needs a
model: set `OPENAI_API_KEY` in `.dev.vars`, or `HOSTED_MODEL_BASE_URL` to a model on this computer.

## Before launching

1. Buy the domain on Cloudflare and set `HOSTED_DOMAIN` in `wrangler.hosted.jsonc`; uncomment its two
   routes (the domain itself, and `www.<domain>`, which sends people to the domain).
2. The Workers Paid plan ($5 a month): the free plan's daily limits fit one family, not a whole service.
3. A model key with a monthly spending limit, only for this service:
   `wrangler secret put OPENAI_API_KEY -c wrangler.hosted.jsonc`.
4. A Turnstile widget for the domain: `TURNSTILE_SITE_KEY` in the vars, and
   `wrangler secret put TURNSTILE_SECRET -c wrangler.hosted.jsonc`; and a long random secret that
   keys the sign-up limit, so it never keeps anything an address can be read back from:
   `wrangler secret put HOSTED_ADDRESS_SECRET -c wrangler.hosted.jsonc` (for example the output of
   `openssl rand -base64 32`). On any domain but `localhost`, nobody can sign up until both are set.
5. **Photos stay off** until uploaded pictures are checked against known child-abuse images, which
   the service is responsible for once it keeps them. Cloudflare's free CSAM Scanning Tool checks
   only images as they enter Cloudflare's cache, and members' photos are private and never cached,
   so it does not see them as built. Before setting `HOSTED_PHOTOS` to `on`: either serve photos
   through a cached path the tool scans (check it on the real account), or check each upload with a
   hash-matching service such as Microsoft PhotoDNA or Thorn's Safer; and publish an address for
   reporting a picture.
6. A privacy policy and terms, since the service keeps people's memories: set `HOSTED_PRIVACY_URL`
   and `HOSTED_TERMS_URL`, and the sign-up form asks people to agree to them.
7. `pnpm hosted:deploy` from `packages/cloudflare`. Each release is deployed the same way; every
   home runs the new version on its next request.
