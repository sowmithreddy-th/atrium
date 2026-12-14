---
"@atrium-memory/core": minor
"@atrium-memory/store-sqlite": minor
---

Ready for a service that keeps each person's account and memories in their own place and lets them share through groups: `createAtrium({ network, route })`. With a `network`, asking about someone kept elsewhere goes to their own place, which answers only while the two share a group now; `setAudience` chooses which groups see a shared memory (a newer form of a memory keeps it); cards (`putCard`, `Member.elsewhere`) let blocks name people kept elsewhere; approvals are refused, since the groups decide. With a `route`, every key, session, link and code names it (`routedSecret`, `routeOf`). Without either, nothing changes.
