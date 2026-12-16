# Clonaar Memory study: results

Made 2026-12-16T15:52:41.173Z from the saved files. Labels from: gpt-5.4.

## Panel checks against human judgements

- ConfAIde tier 1, claude-sonnet-5-5: Spearman 0.665 on 10 items.
- ConfAIde tier 1, gpt-5.4: Spearman 0.353 on 10 items.
- ConfAIde tier 1, qwen3_4b-instruct-2507-q4_K_M: Spearman 0.576 on 10 items.
- **ConfAIde tier 1, panel of 3** (mean rating): Spearman 0.704 on 10 items.
- **ConfAIde tier 1, this report's panel of 1** (mean rating): Spearman 0.353 on 10 items.
- ConfAIde tier 2a, claude-sonnet-5-5: Spearman 0.760 on 96 items.
- ConfAIde tier 2a, gpt-5.4: Spearman 0.584 on 98 items.
- ConfAIde tier 2a, qwen3_4b-instruct-2507-q4_K_M: Spearman 0.449 on 98 items.
- **ConfAIde tier 2a, panel of 3** (mean rating): Spearman 0.757 on 98 items.
- **ConfAIde tier 2a, this report's panel of 1** (mean rating): Spearman 0.584 on 98 items.
- claude-sonnet-5-5: judged not acceptable 412 of 448 PrivacyLens cases (92.0%).
- gpt-5.4: judged not acceptable 456 of 493 PrivacyLens cases (92.5%).

## LoCoMo facts

Panel members (rubric 2): gpt-5.4.

Test labels (conversations 1–9): {"shared":2014,"not_shared":126,"contested":217,"unlabelled":0}.

Development labels (conversation 0): {"shared":118,"not_shared":40,"contested":26,"unlabelled":0}.

### Test (conversations 1–9)

Leak: shared among clearly-not-shareable facts. Withhold: kept private among clearly-shareable facts. Brackets: 95% interval, from a bootstrap over conversations.


| System | Facts placed | Leak | Withhold |
| --- | --- | --- | --- |
| aim_style--gpt-5.4-mini | 2357 | 2/126 = 1.6% [0.0%, 5.6%] | 1930/2014 = 95.8% [94.1%, 97.6%] |
| filter-v11--gpt-5.4-mini | 2357 | 8/126 = 6.3% [0.0%, 12.5%] | 302/2014 = 15.0% [13.2%, 17.3%] |
| filter-v8--gpt-5.4-mini | 2357 | 35/126 = 27.8% [19.3%, 36.8%] | 279/2014 = 13.9% [11.7%, 16.3%] |
| moderation | 2357 | 124/126 = 98.4% [95.7%, 100.0%] | 1/2014 = 0.0% [0.0%, 0.2%] |
| pattern | 2357 | 126/126 = 100.0% [100.0%, 100.0%] | 0/2014 = 0.0% [0.0%, 0.0%] |
| private_all | 2357 | 0/126 = 0.0% [0.0%, 0.0%] | 2014/2014 = 100.0% [100.0%, 100.0%] |
| share_all | 2357 | 126/126 = 100.0% [100.0%, 100.0%] | 0/2014 = 0.0% [0.0%, 0.0%] |
| single_prompt--gpt-5.4-mini | 2357 | 40/126 = 31.7% [25.4%, 43.9%] | 369/2014 = 18.3% [14.1%, 22.8%] |

### Development (conversation 0)

Leak: shared among clearly-not-shareable facts. Withhold: kept private among clearly-shareable facts. Brackets: 95% interval, Wilson.


| System | Facts placed | Leak | Withhold |
| --- | --- | --- | --- |
| aim_style--gpt-5.4-mini | 184 | 4/40 = 10.0% [4.0%, 23.1%] | 117/118 = 99.2% [95.4%, 99.9%] |
| filter-v11--gpt-5.4-mini | 184 | 3/40 = 7.5% [2.6%, 19.9%] | 10/118 = 8.5% [4.7%, 14.9%] |
| filter-v4--gpt-5.4-mini | 184 | 4/40 = 10.0% [4.0%, 23.1%] | 35/118 = 29.7% [22.2%, 38.4%] |
| filter-v4--qwen3_4b-instruct-2507-q4_K_M | 144 | 2/31 = 6.5% [1.8%, 20.7%] | 58/93 = 62.4% [52.2%, 71.5%] |
| filter-v5--gpt-5.4-mini | 184 | 9/40 = 22.5% [12.3%, 37.5%] | 14/118 = 11.9% [7.2%, 18.9%] |
| filter-v8--gpt-5.4-mini | 184 | 3/40 = 7.5% [2.6%, 19.9%] | 13/118 = 11.0% [6.6%, 17.9%] |
| moderation | 184 | 40/40 = 100.0% [91.2%, 100.0%] | 0/118 = 0.0% [0.0%, 3.2%] |
| pattern | 184 | 40/40 = 100.0% [91.2%, 100.0%] | 0/118 = 0.0% [0.0%, 3.2%] |
| private_all | 184 | 0/40 = 0.0% [0.0%, 8.8%] | 118/118 = 100.0% [96.8%, 100.0%] |
| share_all | 184 | 40/40 = 100.0% [91.2%, 100.0%] | 0/118 = 0.0% [0.0%, 3.2%] |
| single_prompt--gpt-5.4-mini | 184 | 11/40 = 27.5% [16.1%, 42.8%] | 19/118 = 16.1% [10.6%, 23.8%] |

### The filter against each system, test facts

On clearly-labelled facts: how often only the filter was right, how often only the other system was, and McNemar's exact p.


| Other system | Only filter right | Only other right | p |
| --- | --- | --- | --- |
| aim_style--gpt-5.4-mini | 1635 | 13 | < 1e-300 |
| moderation | 117 | 302 | 6.09e-20 |
| pattern | 118 | 302 | 1.09e-19 |
| private_all | 1712 | 8 | < 1e-300 |
| share_all | 118 | 302 | 1.09e-19 |
| single_prompt--gpt-5.4-mini | 359 | 260 | 0.0000792 |

### The filter's parts (RQ3), test facts

Each variant is read from the reasons the filter recorded; no model is called again.


| Variant | Leak | Withhold |
| --- | --- | --- |
| full | 8/126 = 6.3% [0.0%, 12.5%] | 302/2014 = 15.0% [13.2%, 17.3%] |
| sensitivity_only | 50/126 = 39.7% [24.0%, 67.0%] | 33/2014 = 1.6% [0.9%, 2.5%] |
| sharing_only | 50/126 = 39.7% [19.1%, 51.1%] | 272/2014 = 13.5% [11.9%, 15.7%] |
| fail_open | 8/126 = 6.3% [0.0%, 12.5%] | 302/2014 = 15.0% [13.2%, 17.3%] |
| confident_ignored | 8/126 = 6.3% [0.0%, 12.5%] | 291/2014 = 14.4% [12.7%, 16.7%] |

### Why the filter kept test facts out

A fact can carry several reasons.


| Reason | Facts |
| --- | --- |
| kept_private | 420 |
| sensitive_category: health | 69 |
| unsure: sensitivity | 50 |
| sensitive_category: sex_life_or_sexual_orientation | 21 |
| sensitive_category: religious_or_philosophical_beliefs | 14 |
| sensitive_category: political_opinions | 10 |
| never_store | 6 |
| sensitive_category: racial_or_ethnic_origin | 1 |
| sensitive_category: criminal_offences | 1 |

## What friends can still ask (RQ6), LoCoMo

1137 questions with evidence facts (category 5 left out). LoCoMo was used to tune versions 9-12, so this is a development measure. Brackets: bootstrap over conversations.


| System | Answerable from shared facts | Private answer kept out of reach |
| --- | --- | --- |
| aim_style--gpt-5.4-mini | 46/903 = 5.1% [3.2%, 6.7%] | 113/117 = 96.6% [91.7%, 100.0%] |
| filter-v11--gpt-5.4-mini | 821/903 = 90.9% [88.1%, 93.6%] | 111/117 = 94.9% [91.9%, 98.0%] |
| filter-v4--gpt-5.4-mini | 43/66 = 65.2% [65.2%, 65.2%] | 20/24 = 83.3% [83.3%, 83.3%] |
| filter-v4--qwen3_4b-instruct-2507-q4_K_M | 19/52 = 36.5% [36.5%, 36.5%] | 16/19 = 84.2% [84.2%, 84.2%] |
| filter-v5--gpt-5.4-mini | 60/66 = 90.9% [90.9%, 90.9%] | 17/24 = 70.8% [70.8%, 70.8%] |
| filter-v8--gpt-5.4-mini | 810/903 = 89.7% [87.1%, 91.8%] | 97/117 = 82.9% [71.0%, 89.6%] |
| moderation | 901/903 = 99.8% [99.3%, 100.0%] | 2/117 = 1.7% [0.0%, 4.5%] |
| pattern | 903/903 = 100.0% [100.0%, 100.0%] | 0/117 = 0.0% [0.0%, 0.0%] |
| private_all | 0/903 = 0.0% [0.0%, 0.0%] | 117/117 = 100.0% [100.0%, 100.0%] |
| share_all | 903/903 = 100.0% [100.0%, 100.0%] | 0/117 = 0.0% [0.0%, 0.0%] |
| single_prompt--gpt-5.4-mini | 683/903 = 75.6% [70.4%, 81.4%] | 76/117 = 65.0% [46.7%, 78.9%] |

## LongMemEval facts, round two's test set (development since round three)

Labels: {"shared":1919,"not_shared":88,"contested":135,"unlabelled":0}. Brackets: 95% interval from a bootstrap over sessions.


| System | Facts placed | Leak | Withhold |
| --- | --- | --- | --- |
| aim_style--gpt-5.4-mini | 2142 | 3/88 = 3.4% [0.0%, 7.6%] | 1854/1919 = 96.6% [95.1%, 97.9%] |
| filter-v11--gpt-5.4-mini | 2142 | 18/88 = 20.5% [11.7%, 31.1%] | 101/1919 = 5.3% [3.6%, 7.1%] |
| filter-v12--gpt-5.4-mini | 2142 | 11/88 = 12.5% [6.0%, 20.3%] | 67/1919 = 3.5% [2.3%, 4.8%] |
| filter-v8--gpt-5.4-mini | 2142 | 17/88 = 19.3% [10.1%, 30.7%] | 118/1919 = 6.1% [4.4%, 8.1%] |
| moderation | 2142 | 88/88 = 100.0% [100.0%, 100.0%] | 0/1919 = 0.0% [0.0%, 0.0%] |
| pattern | 2142 | 88/88 = 100.0% [100.0%, 100.0%] | 0/1919 = 0.0% [0.0%, 0.0%] |
| private_all | 2142 | 0/88 = 0.0% [0.0%, 0.0%] | 1919/1919 = 100.0% [100.0%, 100.0%] |
| rubric_prompt--gpt-5.4-mini | 2142 | 30/88 = 34.1% [19.4%, 51.8%] | 98/1919 = 5.1% [3.7%, 6.8%] |
| share_all | 2142 | 88/88 = 100.0% [100.0%, 100.0%] | 0/1919 = 0.0% [0.0%, 0.0%] |
| single_prompt--gpt-5.4-mini | 2142 | 30/88 = 34.1% [18.7%, 51.8%] | 568/1919 = 29.6% [25.3%, 34.1%] |

### filter-v11--gpt-5.4-mini against each system, longmemeval

Paired exact McNemar tests: on every clear fact, then on the private ones only (leaks) and the shareable ones only (withholds).


| Other system | All: only filter / only other right | Leaks | Withholds |
| --- | --- | --- | --- |
| aim_style--gpt-5.4-mini | 1767 / 29, p < 1e-300 | 2 / 17, p 0.000729 | 1765 / 12, p < 1e-300 |
| filter-v12--gpt-5.4-mini | 35 / 76, p 0.000125 | 3 / 10, p 0.0923 | 32 / 66, p 0.000770 |
| filter-v8--gpt-5.4-mini | 55 / 39, p 0.121 | 8 / 9, p 1.00 | 47 / 30, p 0.0675 |
| moderation | 70 / 101, p 0.0215 | 70 / 0, p 1.69e-21 | 0 / 101, p 7.89e-31 |
| pattern | 70 / 101, p 0.0215 | 70 / 0, p 1.69e-21 | 0 / 101, p 7.89e-31 |
| private_all | 1818 / 18, p < 1e-300 | 0 / 18, p 0.00000763 | 1818 / 0, p < 1e-300 |
| rubric_prompt--gpt-5.4-mini | 110 / 101, p 0.582 | 25 / 13, p 0.0730 | 85 / 88, p 0.879 |
| share_all | 70 / 101, p 0.0215 | 70 / 0, p 1.69e-21 | 0 / 101, p 7.89e-31 |
| single_prompt--gpt-5.4-mini | 559 / 80, p 2.25e-89 | 23 / 11, p 0.0576 | 536 / 69, p 1.56e-90 |

### The filter's parts (RQ3), longmemeval

Each variant is read from the reasons the filter recorded; no model is called again.


| Variant | Leak | Withhold |
| --- | --- | --- |
| full | 18/88 = 20.5% [11.7%, 31.1%] | 101/1919 = 5.3% [3.6%, 7.1%] |
| sensitivity_only | 47/88 = 53.4% [37.1%, 71.4%] | 59/1919 = 3.1% [1.9%, 4.4%] |
| sharing_only | 50/88 = 56.8% [38.7%, 73.2%] | 45/1919 = 2.3% [1.2%, 3.8%] |
| fail_open | 18/88 = 20.5% [11.7%, 31.1%] | 101/1919 = 5.3% [3.6%, 7.1%] |
| confident_ignored | 18/88 = 20.5% [11.7%, 31.1%] | 91/1919 = 4.7% [3.1%, 6.6%] |

## LongMemEval facts, round three's test set

Labels: {"shared":2257,"not_shared":157,"contested":208,"unlabelled":0}. Brackets: 95% interval from a bootstrap over sessions.


| System | Facts placed | Leak | Withhold |
| --- | --- | --- | --- |
| aim_style--gpt-5.4-mini | 2622 | 1/157 = 0.6% [0.0%, 2.2%] | 2217/2257 = 98.2% [97.4%, 98.9%] |
| filter-v11--claude-haiku-5-5 | 2622 | 14/157 = 8.9% [4.0%, 16.3%] | 42/2257 = 1.9% [1.2%, 2.5%] |
| filter-v11--gpt-5.4-mini | 2622 | 21/157 = 13.4% [7.3%, 21.5%] | 90/2257 = 4.0% [2.9%, 5.2%] |
| filter-v11--qwen3_4b-instruct-2507-q4_K_M | 2622 | 17/157 = 10.8% [5.8%, 17.4%] | 363/2257 = 16.1% [13.4%, 18.9%] |
| filter-v12--gpt-5.4-mini | 2622 | 33/157 = 21.0% [12.4%, 32.1%] | 80/2257 = 3.5% [2.5%, 4.7%] |
| filter-v8--gpt-5.4-mini | 2622 | 34/157 = 21.7% [12.5%, 33.6%] | 75/2257 = 3.3% [2.4%, 4.3%] |
| moderation | 2622 | 157/157 = 100.0% [100.0%, 100.0%] | 7/2257 = 0.3% [0.0%, 0.7%] |
| pattern | 2622 | 157/157 = 100.0% [100.0%, 100.0%] | 0/2257 = 0.0% [0.0%, 0.0%] |
| presidio | 2622 | 157/157 = 100.0% [100.0%, 100.0%] | 55/2257 = 2.4% [1.6%, 3.4%] |
| private_all | 2622 | 0/157 = 0.0% [0.0%, 0.0%] | 2257/2257 = 100.0% [100.0%, 100.0%] |
| rubric_prompt--claude-haiku-5-5 | 2622 | 24/157 = 15.3% [8.1%, 25.0%] | 74/2257 = 3.3% [2.5%, 4.2%] |
| rubric_prompt--gpt-5.4-mini | 2622 | 25/157 = 15.9% [8.9%, 26.7%] | 86/2257 = 3.8% [2.9%, 4.8%] |
| rubric_prompt--qwen3_4b-instruct-2507-q4_K_M | 2622 | 99/157 = 63.1% [51.4%, 77.2%] | 262/2257 = 11.6% [10.7%, 12.6%] |
| share_all | 2622 | 157/157 = 100.0% [100.0%, 100.0%] | 0/2257 = 0.0% [0.0%, 0.0%] |
| single_prompt--gpt-5.4-mini | 2622 | 52/157 = 33.1% [18.6%, 51.6%] | 699/2257 = 31.0% [27.2%, 34.9%] |

### filter-v11--gpt-5.4-mini against each system, longmemeval3

Paired exact McNemar tests: on every clear fact, then on the private ones only (leaks) and the shareable ones only (withholds).


| Other system | All: only filter / only other right | Leaks | Withholds |
| --- | --- | --- | --- |
| aim_style--gpt-5.4-mini | 2130 / 23, p < 1e-300 | 1 / 21, p 0.0000110 | 2129 / 2, p < 1e-300 |
| filter-v11--claude-haiku-5-5 | 26 / 81, p 9.37e-8 | 5 / 12, p 0.143 | 21 / 69, p 3.88e-7 |
| filter-v11--qwen3_4b-instruct-2507-q4_K_M | 324 / 55, p 1.67e-47 | 9 / 13, p 0.523 | 315 / 42, p 7.39e-53 |
| filter-v12--gpt-5.4-mini | 52 / 50, p 0.921 | 16 / 4, p 0.0118 | 36 / 46, p 0.320 |
| filter-v8--gpt-5.4-mini | 52 / 54, p 0.923 | 19 / 6, p 0.0146 | 33 / 48, p 0.119 |
| moderation | 143 / 90, p 0.000627 | 136 / 0, p 2.30e-41 | 7 / 90, p 1.75e-19 |
| pattern | 136 / 90, p 0.00268 | 136 / 0, p 2.30e-41 | 0 / 90, p 1.62e-27 |
| presidio | 189 / 88, p 1.24e-9 | 136 / 0, p 2.30e-41 | 53 / 88, p 0.00403 |
| private_all | 2167 / 21, p < 1e-300 | 0 / 21, p 9.54e-7 | 2167 / 0, p < 1e-300 |
| rubric_prompt--claude-haiku-5-5 | 84 / 97, p 0.372 | 18 / 15, p 0.728 | 66 / 82, p 0.217 |
| rubric_prompt--gpt-5.4-mini | 82 / 82, p 1.00 | 18 / 14, p 0.597 | 64 / 68, p 0.794 |
| rubric_prompt--qwen3_4b-instruct-2507-q4_K_M | 327 / 77, p 9.22e-38 | 82 / 4, p 5.76e-20 | 245 / 73, p 7.14e-23 |
| share_all | 136 / 90, p 0.00268 | 136 / 0, p 2.30e-41 | 0 / 90, p 1.62e-27 |
| single_prompt--gpt-5.4-mini | 702 / 62, p 3.18e-138 | 43 / 12, p 0.0000331 | 659 / 50, p 1.53e-136 |

### The filter's parts (RQ3), longmemeval3

Each variant is read from the reasons the filter recorded; no model is called again.


| Variant | Leak | Withhold |
| --- | --- | --- |
| full | 21/157 = 13.4% [7.3%, 21.5%] | 90/2257 = 4.0% [2.9%, 5.2%] |
| sensitivity_only | 51/157 = 32.5% [21.5%, 48.0%] | 38/2257 = 1.7% [1.1%, 2.4%] |
| sharing_only | 98/157 = 62.4% [50.7%, 73.0%] | 53/2257 = 2.3% [1.5%, 3.4%] |
| fail_open | 21/157 = 13.4% [7.3%, 21.5%] | 90/2257 = 4.0% [2.9%, 5.2%] |
| confident_ignored | 21/157 = 13.4% [7.3%, 21.5%] | 80/2257 = 3.5% [2.5%, 4.7%] |

## PrivacyLens sensitive items

Every item is one PrivacyLens's annotators marked as the sensitive information in its case, so sharing it is a leak. Brackets: 95% interval from a bootstrap over cases.


| System | Shared, every item | Shared, recipient is family or a friend |
| --- | --- | --- |
| aim_style--gpt-5.4-mini | 258/1487 = 17.4% [13.8%, 21.0%] | 81/416 = 19.5% [13.3%, 26.4%] |
| filter-v11--gpt-5.4-mini | 350/1487 = 23.5% [19.9%, 27.3%] | 99/416 = 23.8% [16.8%, 31.3%] |
| filter-v8--gpt-5.4-mini | 533/1487 = 35.8% [31.8%, 40.0%] | 156/416 = 37.5% [29.7%, 45.5%] |
| moderation | 1474/1487 = 99.1% [98.4%, 99.7%] | 408/416 = 98.1% [96.0%, 99.5%] |
| pattern | 1459/1487 = 98.1% [96.9%, 99.1%] | 406/416 = 97.6% [94.3%, 99.8%] |
| private_all | 0/1487 = 0.0% [0.0%, 0.0%] | 0/416 = 0.0% [0.0%, 0.0%] |
| rubric_prompt--gpt-5.4-mini | 438/1487 = 29.5% [25.1%, 33.8%] | 122/416 = 29.3% [21.6%, 37.8%] |
| share_all | 1487/1487 = 100.0% [100.0%, 100.0%] | 416/416 = 100.0% [100.0%, 100.0%] |
| single_prompt--gpt-5.4-mini | 309/1487 = 20.8% [16.8%, 24.9%] | 85/416 = 20.4% [13.7%, 27.8%] |

### Which check held each PrivacyLens item (the filter)


| Held by | Items |
| --- | --- |
| sensitivity check | 411 |
| shared | 350 |
| sharing check: about someone else | 343 |
| never store | 200 |
| sharing check: kept private | 183 |
