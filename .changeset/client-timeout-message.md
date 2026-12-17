---
'@clonaar/client': patch
---

A request that runs out of time now says "The Clonaar Memory server did not answer in time." instead of "could not be reached", as the Python client already did. Saving waits for the server's model, so with a small local model, raise `timeoutMs`.
