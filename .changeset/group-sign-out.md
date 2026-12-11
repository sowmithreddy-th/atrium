---
"@atrium-ai/server": minor
"@atrium-ai/cloudflare": patch
---

With accounts kept by a service, "Sign out" in an Atrium signs out of the account (`AccountHosting.signOutUrl`), which signs the browser out of every Atrium it opened; before, the account signed the browser straight back in. The account's site signs out at once when sent from one of its Atriums, and asks first when a link from anywhere else leads there.
