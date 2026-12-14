---
"@atrium-memory/core": minor
"@atrium-memory/server": minor
"@atrium-memory/client": minor
---

How someone decides, not only what they like:

- **How you decide.** Members answer ten questions about how they choose (the best kind of gift for
  them, planning style, what is worth paying more for, how they buy something big) on their page. Each
  answer is one memory holding the question and the answer, placed like any memory; a new answer
  replaces the old one, and stays private if the member had made the old one private.
- **Answering rules.** `ask_about_person` returns `how_to_answer`, and `POST /v1/ask` returns
  `guidance`: the assistant keeps what the person shared, a guess about their tastes with its reason,
  and what they never shared apart, and never guesses what is happening in their life, a money
  choice, how they would feel, another person or a sensitive category.
- **Reasons kept.** `save_memories` asks the assistant to keep the reason the member gave for a
  choice in the same fact, and never to add one.
- **Download your memories** from the member page, as a JSON file with each memory's placement.
