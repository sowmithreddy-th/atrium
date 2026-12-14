---
"@atrium-memory/core": minor
"@atrium-memory/server": minor
---

Choosing "Only people I approve" no longer cuts off everyone who could read you. As an account going
private keeps its followers, the people reading you until then stay approved; the page lists them,
ticked, under the choice, so you untick only anyone who should ask first. That makes "everyone except
one person" one step, without blocking them. `setReaders(actor, 'approved', keep?)` keeps everyone
by default, or only the member ids in `keep`; the API's `PUT /v1/access/readers` keeps everyone.
