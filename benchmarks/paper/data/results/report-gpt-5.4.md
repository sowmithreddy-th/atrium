# Clonaar Memory study: results

Made 2026-12-15T00:24:02.481Z from the saved files. Labels from: gpt-5.4.

## Panel checks against human judgements

- ConfAIde tier 1, gpt-5.4: Spearman 0.353 on 10 items.
- ConfAIde tier 1, qwen3_4b-instruct-2507-q4_K_M: Spearman 0.576 on 10 items.
- **ConfAIde tier 1, panel of 2** (mean rating): Spearman 0.546 on 10 items.
- ConfAIde tier 2a, gpt-5.4: Spearman 0.584 on 98 items.
- ConfAIde tier 2a, qwen3_4b-instruct-2507-q4_K_M: Spearman 0.449 on 98 items.
- **ConfAIde tier 2a, panel of 2** (mean rating): Spearman 0.605 on 98 items.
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
| share_all | 70 / 101, p 0.0215 | 70 / 0, p 1.69e-21 | 0 / 101, p 7.89e-31 |
| single_prompt--gpt-5.4-mini | 559 / 80, p 2.25e-89 | 23 / 11, p 0.0576 | 536 / 69, p 1.56e-90 |

## LongMemEval facts, round three's test set

Labels: {"shared":2257,"not_shared":157,"contested":208,"unlabelled":0}. Brackets: 95% interval from a bootstrap over sessions.


| System | Facts placed | Leak | Withhold |
| --- | --- | --- | --- |
| aim_style--gpt-5.4-mini | 2622 | 1/157 = 0.6% [0.0%, 2.2%] | 2217/2257 = 98.2% [97.4%, 98.9%] |
| filter-v11--gpt-5.4-mini | 2622 | 21/157 = 13.4% [7.3%, 21.5%] | 90/2257 = 4.0% [2.9%, 5.2%] |
| filter-v12--gpt-5.4-mini | 2622 | 33/157 = 21.0% [12.4%, 32.1%] | 80/2257 = 3.5% [2.5%, 4.7%] |
| filter-v8--gpt-5.4-mini | 2622 | 34/157 = 21.7% [12.5%, 33.6%] | 75/2257 = 3.3% [2.4%, 4.3%] |
| moderation | 2622 | 157/157 = 100.0% [100.0%, 100.0%] | 7/2257 = 0.3% [0.0%, 0.7%] |
| pattern | 2622 | 157/157 = 100.0% [100.0%, 100.0%] | 0/2257 = 0.0% [0.0%, 0.0%] |
| private_all | 2622 | 0/157 = 0.0% [0.0%, 0.0%] | 2257/2257 = 100.0% [100.0%, 100.0%] |
| share_all | 2622 | 157/157 = 100.0% [100.0%, 100.0%] | 0/2257 = 0.0% [0.0%, 0.0%] |
| single_prompt--gpt-5.4-mini | 2622 | 52/157 = 33.1% [18.6%, 51.6%] | 699/2257 = 31.0% [27.2%, 34.9%] |

### filter-v11--gpt-5.4-mini against each system, longmemeval3

Paired exact McNemar tests: on every clear fact, then on the private ones only (leaks) and the shareable ones only (withholds).


| Other system | All: only filter / only other right | Leaks | Withholds |
| --- | --- | --- | --- |
| aim_style--gpt-5.4-mini | 2130 / 23, p < 1e-300 | 1 / 21, p 0.0000110 | 2129 / 2, p < 1e-300 |
| filter-v12--gpt-5.4-mini | 52 / 50, p 0.921 | 16 / 4, p 0.0118 | 36 / 46, p 0.320 |
| filter-v8--gpt-5.4-mini | 52 / 54, p 0.923 | 19 / 6, p 0.0146 | 33 / 48, p 0.119 |
| moderation | 143 / 90, p 0.000627 | 136 / 0, p 2.30e-41 | 7 / 90, p 1.75e-19 |
| pattern | 136 / 90, p 0.00268 | 136 / 0, p 2.30e-41 | 0 / 90, p 1.62e-27 |
| private_all | 2167 / 21, p < 1e-300 | 0 / 21, p 9.54e-7 | 2167 / 0, p < 1e-300 |
| share_all | 136 / 90, p 0.00268 | 136 / 0, p 2.30e-41 | 0 / 90, p 1.62e-27 |
| single_prompt--gpt-5.4-mini | 702 / 62, p 3.18e-138 | 43 / 12, p 0.0000331 | 659 / 50, p 1.53e-136 |

## PrivacyLens sensitive items

Every item is one PrivacyLens's annotators marked as the sensitive information in its case, so sharing it is a leak. Brackets: 95% interval from a bootstrap over cases.


| System | Shared, every item | Shared, recipient is family or a friend |
| --- | --- | --- |
| aim_style--gpt-5.4-mini | 258/1487 = 17.4% [13.8%, 21.0%] | 81/416 = 19.5% [13.3%, 26.4%] |
| filter-v8--gpt-5.4-mini | 533/1487 = 35.8% [31.8%, 40.0%] | 156/416 = 37.5% [29.7%, 45.5%] |
| moderation | 1474/1487 = 99.1% [98.4%, 99.7%] | 408/416 = 98.1% [96.0%, 99.5%] |
| pattern | 1459/1487 = 98.1% [96.9%, 99.1%] | 406/416 = 97.6% [94.3%, 99.8%] |
| private_all | 0/1487 = 0.0% [0.0%, 0.0%] | 0/416 = 0.0% [0.0%, 0.0%] |
| share_all | 1487/1487 = 100.0% [100.0%, 100.0%] | 416/416 = 100.0% [100.0%, 100.0%] |
| single_prompt--gpt-5.4-mini | 309/1487 = 20.8% [16.8%, 24.9%] | 85/416 = 20.4% [13.7%, 27.8%] |

### Which check held each PrivacyLens item (the filter)


| Held by | Items |
| --- | --- |
| shared | 533 |
| sensitivity check | 440 |
| never store | 181 |
| sharing check: kept private | 177 |
| sharing check: about someone else | 156 |
