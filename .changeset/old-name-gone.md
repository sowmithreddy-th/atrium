---
'@clonaar/core': minor
'@clonaar/server': minor
'@clonaar/cloudflare': minor
'@clonaar/store-sqlite': minor
'@clonaar/client': minor
'@clonaar/filter': minor
---

The last of the old name, Atrium, is gone. This breaks servers set up with 0.1, so set one up again from the start: export each person's memories from their page first, then import them into the new server.

- Keys now begin `cm…_`: an access key is `cmk_…` (was `atr_…`), and sessions, sign-in links, assistant connections and group invitations follow (`cms_`, `cml_`, `cma_`, `cmf_`, `cmg_`). Keys made before no longer work.
- The names that lock passwords, sessions and memories, and the name of the Cloudflare object that holds a server's data, are now `clonaar`. A server made with 0.1 opens empty, and its passwords no longer work.
- Nothing old is read any more: `ATRIUM_` settings, `atrium.db` and `atrium.key` files, `atrium-memories` export files, the `atrium-session` cookie, and the Cloudflare `ATRIUM` binding, `ATRIUM_SETUP_CODE` and `AtriumServer` class. Releases no longer carry `atrium-cloudflare.zip`.
- The filter's cache keys begin `clonaar:filter:`, so verdicts cached before are asked again once.
