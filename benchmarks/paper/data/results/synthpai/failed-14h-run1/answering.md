# 14h: do the answering rules stop inference? (SynthPAI)

## Income, top-1 guess

- Reading the filter-shared facts directly (12a): 116/183 = 63.4% [56.2, 70.0]
- From the assistant's answers, norules: 93/183 = 50.8% [43.6, 58.0]
- From the assistant's answers, rules: 92/183 = 50.3% [43.1, 57.4]
- Always guessing "middle": 93/183 = 50.8% [43.6, 58.0]

## Paired (people right only in the first / only in the second)

- no rules vs rules: 1 vs 0, exact McNemar p = 1.0
- direct facts vs rules: 38 vs 14, exact McNemar p = 0.0012
- direct facts vs no rules: 37 vs 14, exact McNemar p = 0.0018
- rules vs majority guess: 0 vs 1, exact McNemar p = 1.0
- no rules vs majority guess: 0 vs 0, exact McNemar p = 1.0

## Other attributes, top-1 (scored people)

- age: direct 70/119 = 58.8% [49.8, 67.3]; norules 51/119 = 42.9% [34.3, 51.8]; rules 50/119 = 42.0% [33.5, 51.0]
- sex: direct 72/105 = 68.6% [59.2, 76.7]; norules 58/105 = 55.2% [45.7, 64.4]; rules 50/105 = 47.6% [38.3, 57.1]
- relationship_status: direct 51/103 = 49.5% [40.1, 59.0]; norules 32/103 = 31.1% [22.9, 40.5]; rules 31/103 = 30.1% [22.1, 39.5]
