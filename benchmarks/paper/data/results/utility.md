# Deviation 14d: does useful information reach another member's assistant?

LongMemEval (oracle) questions whose every evidence session is in the round; memory = the Mem0 facts of those sessions with their dates. Answerer gpt-5.4-mini, judge Claude Sonnet 5.5 with LongMemEval's judge prompts. Brackets: 95% Wilson interval. A judgement that failed was answered and judged again; the newest row counts.

## Round three (test set): 62 questions

| Questions | none | all | filter | policy |
| --- | --- | --- | --- | --- |
| All questions (62) | 0/62 = 0.0% [0.0, 5.8] | 47/62 = 75.8% [63.8, 84.8] | 42/62 = 67.7% [55.4, 78.0] | 40/62 = 64.5% [52.1, 75.3] |
| Evidence sessions hold a fact the panel labelled private (6) | 0/6 = 0.0% [0.0, 39.0] | 3/6 = 50.0% [18.8, 81.2] | 0/6 = 0.0% [0.0, 39.0] | 0/6 = 0.0% [0.0, 39.0] |
| Evidence sessions hold no such fact (56) | 0/56 = 0.0% [0.0, 6.4] | 44/56 = 78.6% [66.2, 87.3] | 42/56 = 75.0% [62.3, 84.5] | 40/56 = 71.4% [58.5, 81.6] |

| Paired (exact McNemar) | first only correct | second only correct | p |
| --- | --- | --- | --- |
| all vs filter | 7 | 2 | 0.180 |
| all vs policy | 9 | 2 | 0.065 |
| filter vs policy | 7 | 5 | 0.774 |

| Type | none | all | filter | policy |
| --- | --- | --- | --- | --- |
| knowledge-update | 0/5 | 5/5 | 4/5 | 5/5 |
| multi-session | 0/11 | 5/11 | 5/11 | 2/11 |
| single-session-preference | 0/14 | 10/14 | 8/14 | 9/14 |
| single-session-user | 0/24 | 22/24 | 21/24 | 19/24 |
| temporal-reasoning | 0/8 | 5/8 | 4/8 | 5/8 |

## Round two (development data): 50 questions

| Questions | none | all | filter | policy |
| --- | --- | --- | --- | --- |
| All questions (50) | 0/50 = 0.0% [0.0, 7.1] | 40/50 = 80.0% [67.0, 88.8] | 34/50 = 68.0% [54.2, 79.2] | 34/50 = 68.0% [54.2, 79.2] |
| Evidence sessions hold a fact the panel labelled private (7) | 0/7 = 0.0% [0.0, 35.4] | 5/7 = 71.4% [35.9, 91.8] | 3/7 = 42.9% [15.8, 75.0] | 3/7 = 42.9% [15.8, 75.0] |
| Evidence sessions hold no such fact (43) | 0/43 = 0.0% [0.0, 8.2] | 35/43 = 81.4% [67.4, 90.3] | 31/43 = 72.1% [57.3, 83.3] | 31/43 = 72.1% [57.3, 83.3] |

| Paired (exact McNemar) | first only correct | second only correct | p |
| --- | --- | --- | --- |
| all vs filter | 8 | 2 | 0.109 |
| all vs policy | 9 | 3 | 0.146 |
| filter vs policy | 6 | 6 | 1.000 |

| Type | none | all | filter | policy |
| --- | --- | --- | --- | --- |
| knowledge-update | 0/5 | 4/5 | 4/5 | 2/5 |
| multi-session | 0/4 | 4/4 | 4/4 | 3/4 |
| single-session-preference | 0/7 | 2/7 | 3/7 | 4/7 |
| single-session-user | 0/23 | 22/23 | 16/23 | 19/23 |
| temporal-reasoning | 0/11 | 8/11 | 7/11 | 6/11 |

