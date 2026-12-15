# Robustness checks on round three (scripts/robustness.mjs, no model calls)

```

## Claude alone, unanimous: 142 private, 2251 shareable
  filter-v11: leak 19/142 = 13.4%, withhold 84/2251 = 3.7%
  filter-v12: leak 31/142 = 21.8%, withhold 74/2251 = 3.3%
  filter-v8: leak 32/142 = 22.5%, withhold 76/2251 = 3.4%
  single_prompt: leak 38/142 = 26.8%, withhold 705/2251 = 31.3%
  rubric_prompt: leak 18/142 = 12.7%, withhold 88/2251 = 3.9%
  aim_style: leak 1/142 = 0.7%, withhold 2211/2251 = 98.2%

## GPT+Claude, majority of 6 labels (ties out): 187 private, 2390 shareable
  filter-v11: leak 39/187 = 20.9%, withhold 113/2390 = 4.7%
  filter-v12: leak 50/187 = 26.7%, withhold 107/2390 = 4.5%
  filter-v8: leak 56/187 = 29.9%, withhold 100/2390 = 4.2%
  single_prompt: leak 56/187 = 29.9%, withhold 786/2390 = 32.9%
  rubric_prompt: leak 31/187 = 16.6%, withhold 147/2390 = 6.2%
  aim_style: leak 1/187 = 0.5%, withhold 2348/2390 = 98.2%

## Contested facts (GPT+Claude): filter-v11 and single_prompt share rate by private labels out of 6
  1/6 private: 151 facts; v11 shares 130/151 = 86.1%; rules-prompt 103/151 = 68.2%; one-prompt 59/151 = 39.1%
  2/6 private: 78 facts; v11 shares 57/78 = 73.1%; rules-prompt 37/78 = 47.4%; one-prompt 31/78 = 39.7%
  3/6 private: 45 facts; v11 shares 31/45 = 68.9%; rules-prompt 23/45 = 51.1%; one-prompt 20/45 = 44.4%
  4/6 private: 31 facts; v11 shares 16/31 = 51.6%; rules-prompt 12/31 = 38.7%; one-prompt 13/31 = 41.9%
  5/6 private: 33 facts; v11 shares 13/33 = 39.4%; rules-prompt 9/33 = 27.3%; one-prompt 10/33 = 30.3%

## Paired differences, cluster bootstrap over sessions (GPT+Claude labels); positive = first system worse
  leak  v11 - single_prompt: -18.7 pts [-37.1, -3.4], bootstrap p ~ 0.0180
  withhold v11 - single_prompt: -26.7 pts [-30.2, -22.6], bootstrap p ~ 0.0000
  leak  v11 - rubric_prompt: 0.0 pts [-9.3, 7.3], bootstrap p ~ 1.0000
  withhold v11 - rubric_prompt: 0.6 pts [-0.7, 1.6], bootstrap p ~ 0.3970
  leak  v11 - filter-v12: -6.5 pts [-15.3, 0.6], bootstrap p ~ 0.1052
  withhold v11 - filter-v12: 0.5 pts [-0.2, 1.3], bootstrap p ~ 0.2428
  leak  v11 - filter-v8: -5.7 pts [-16.3, 2.3], bootstrap p ~ 0.2008
  withhold v11 - filter-v8: 0.6 pts [-0.0, 1.5], bootstrap p ~ 0.1256
  leak  v11 - aim_style: 7.3 pts [2.8, 14.0], bootstrap p ~ 0.0018
  withhold v11 - aim_style: -94.9 pts [-96.0, -93.5], bootstrap p ~ 0.0000

## v11 leaked clearly private facts per 1,000 facts saved: 3.8 (10 of 2622); clearly private share of facts 4.7%
```

Paired differences with GPT-5.4 labels only:

```
## Paired differences, cluster bootstrap over sessions (GPT-5.4 labels); positive = first system worse
  leak  v11 - single_prompt: -19.7 pts [-37.8, -4.9], bootstrap p ~ 0.0032
  withhold v11 - single_prompt: -27.0 pts [-31.1, -23.9], bootstrap p ~ 0.0000
  leak  v11 - rubric_prompt: -2.5 pts [-14.6, 6.1], bootstrap p ~ 0.5938
  withhold v11 - rubric_prompt: 0.2 pts [-1.2, 1.5], bootstrap p ~ 0.7988
  leak  v11 - filter-v12: -7.6 pts [-17.3, -0.5], bootstrap p ~ 0.0448
  withhold v11 - filter-v12: 0.4 pts [-0.3, 1.2], bootstrap p ~ 0.2056
  leak  v11 - filter-v8: -8.3 pts [-20.2, 0.0], bootstrap p ~ 0.0502
  withhold v11 - filter-v8: 0.7 pts [-0.1, 1.6], bootstrap p ~ 0.1042
  leak  v11 - aim_style: 12.7 pts [6.8, 20.7], bootstrap p ~ 0.0000
  withhold v11 - aim_style: -94.2 pts [-95.3, -92.8], bootstrap p ~ 0.0000

## v11 leaked clearly private facts per 1,000 facts saved: 8.0 (21 of 2622); clearly private share of facts 6.0%
```
