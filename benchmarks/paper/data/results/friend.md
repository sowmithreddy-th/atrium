# Deviation 14e: does sharing help a friend decide?

SynthPAI people, four questions a friend asks (gift, dinner, trip, advice). Answerer gpt-5.4-mini; judge Claude Sonnet 5.5, shown all the friend's facts and the four answers in a seeded order, rated each 1-5 for fit. 240 questions, 0 dropped (unreadable judgement). Brackets: bootstrap over people. Paired: people whose mean rating is higher under the first / under the second, exact sign test.

| Set | none | all | filter | policy |
| --- | --- | --- | --- | --- |
| All people (60 people) | 2.16 [2.08, 2.23] | 4.41 [4.34, 4.48] | 4.25 [4.16, 4.33] | 4.27 [4.17, 4.36] |
| People with at least one fact the filter withheld (51 people) | 2.19 [2.12, 2.27] | 4.40 [4.33, 4.48] | 4.23 [4.14, 4.32] | 4.27 [4.16, 4.38] |

| Paired (per person) | All people | Filter withheld a fact |
| --- | --- | --- |
| filter vs none | 60 / 0, p 1.7e-18 | 51 / 0, p 8.9e-16 |
| all vs filter | 33 / 18, p 0.049 | 29 / 17, p 0.10 |
| policy vs none | 60 / 0, p 1.7e-18 | 51 / 0, p 8.9e-16 |
| all vs policy | 32 / 23, p 0.28 | 26 / 20, p 0.46 |
| filter vs policy | 21 / 29, p 0.32 | 16 / 25, p 0.21 |

| Question | none | all | filter | policy |
| --- | --- | --- | --- | --- |
| gift (60) | 2.05 | 4.30 | 4.17 | 4.40 |
| dinner (60) | 2.12 | 4.52 | 4.42 | 4.35 |
| trip (60) | 2.20 | 4.55 | 4.18 | 4.35 |
| advice (60) | 2.27 | 4.28 | 4.22 | 3.97 |

Facts per person (mean): all 21.3, filter-shared 18.9, policy-shared 16.8.
