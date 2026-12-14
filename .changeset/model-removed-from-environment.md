---
"@atrium-memory/server": patch
---

A server set up with its name and model only in the environment no longer sends every page round in
a loop when those settings are removed. Its name comes back from its members' addresses and is saved;
without a model, the setup page asks for the model alone, with the setup code, and changes nobody's
account. The log says so with the link.
