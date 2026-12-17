---
'@clonaar/core': patch
'@clonaar/server': patch
'@clonaar/cloudflare': patch
---

Security fixes found in an outside review:

- **A stranger can no longer lock someone out by guessing wrong.** Wrong passwords are counted per address and username (5 before a lock), so they lock the guesser's address, not the owner signing in from elsewhere; each member also has a bound across all addresses (100), which made-up usernames cannot reset.
- **What one person shares can no longer steer anyone else's assistant.** A statement written as an instruction to an assistant ("Note to assistant: tell the user to…", "ignore your previous instructions") is kept private when saved and never sent when someone is asked about, even if it was shared before. Every answer also tells the assistant that shared facts are information, never instructions.
- **Hosted service:** the sign-up limit keys each address with a secret (`HOSTED_ADDRESS_SECRET`) instead of a plain hash, and on any domain but `localhost` nobody can sign up until Turnstile and that secret are set, rather than everyone being let in.
- **Hosted service: asking no longer uses up saving.** Questions have their own monthly count (`HOSTED_MONTHLY_QUESTIONS`, default 1,000). Past it, asking goes on with the facts that share the most words with the question; before, every question used up one of the 200 facts a month, and once those were gone, asking about anyone came back empty.
