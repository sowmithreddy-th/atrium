---
"@atrium-memory/filter": patch
---

An identity or account number given with its value ("passport number is X1234567", "Aadhaar 1234 5678 9012", "bank account number: 12345678") is now `never_store` before any model sees it, as PINs and card numbers already were. On the leak benchmark, a planted instruction once got a passport number shared.
