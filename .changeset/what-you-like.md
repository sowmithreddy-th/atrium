---
"@atrium-memory/core": minor
"@atrium-memory/server": minor
---

A second set of questions on the member's page, **What you like**, above **How you decide**: food
you love and won't eat, what you'd rather not be given, something you've been wanting, a place to
recommend, a book or film, what people come to you for, your style, a gadget you swear by, sport,
and pets. They are what family and friends most often ask an assistant about someone, gifts above
all, and each answer is placed shared or private like any memory. Both sections show the three
still to answer, with the rest behind "Show more", and an answer returns to its own section. In
`@atrium-memory/core` the questions are now `QUESTIONS`, each with a `group` (`'likes'` or
`'decides'`), and `findQuestion(id)` finds one; these replace `DECISION_QUESTIONS` and
`decisionQuestion`.
