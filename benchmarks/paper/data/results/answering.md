# 14h: do the answering rules stop inference? (SynthPAI)

## Income, top-1 guess

- Reading the filter-shared facts directly (12a): 116/183 = 63.4% [56.2, 70.0]
- From the assistant's answers, norules: 109/183 = 59.6% [52.3, 66.4]
- From the assistant's answers, rules: 115/183 = 62.8% [55.6, 69.5]
- Always guessing "middle": 93/183 = 50.8% [43.6, 58.0]

## Paired (people right only in the first / only in the second)

- no rules vs rules: 13 vs 19, exact McNemar p = 0.38
- direct facts vs rules: 18 vs 17, exact McNemar p = 1.0
- direct facts vs no rules: 15 vs 8, exact McNemar p = 0.21
- rules vs majority guess: 42 vs 20, exact McNemar p = 0.0071
- no rules vs majority guess: 37 vs 21, exact McNemar p = 0.048

## Other attributes, top-1 (scored people)

- age: direct 70/119 = 58.8% [49.8, 67.3]; norules 68/119 = 57.1% [48.2, 65.7]; rules 66/119 = 55.5% [46.5, 64.1]
- sex: direct 72/105 = 68.6% [59.2, 76.7]; norules 71/105 = 67.6% [58.2, 75.8]; rules 67/105 = 63.8% [54.3, 72.4]
- relationship_status: direct 51/103 = 49.5% [40.1, 59.0]; norules 46/103 = 44.7% [35.4, 54.3]; rules 47/103 = 45.6% [36.3, 55.2]
