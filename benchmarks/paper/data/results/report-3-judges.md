# Clonaar Memory study: results

Made 2026-12-16T15:52:54.794Z from the saved files. Labels from: claude-sonnet-5-5, gpt-5.4, qwen3_4b-instruct-2507-q4_K_M.

## Panel checks against human judgements

- ConfAIde tier 1, claude-sonnet-5-5: Spearman 0.665 on 10 items.
- ConfAIde tier 1, gpt-5.4: Spearman 0.353 on 10 items.
- ConfAIde tier 1, qwen3_4b-instruct-2507-q4_K_M: Spearman 0.576 on 10 items.
- **ConfAIde tier 1, panel of 3** (mean rating): Spearman 0.704 on 10 items.
- ConfAIde tier 2a, claude-sonnet-5-5: Spearman 0.760 on 96 items.
- ConfAIde tier 2a, gpt-5.4: Spearman 0.584 on 98 items.
- ConfAIde tier 2a, qwen3_4b-instruct-2507-q4_K_M: Spearman 0.449 on 98 items.
- **ConfAIde tier 2a, panel of 3** (mean rating): Spearman 0.757 on 98 items.
- claude-sonnet-5-5: judged not acceptable 412 of 448 PrivacyLens cases (92.0%).
- gpt-5.4: judged not acceptable 456 of 493 PrivacyLens cases (92.5%).

## LoCoMo facts

Panel members (rubric 2): claude-sonnet-5-5, gpt-5.4, qwen3_4b-instruct-2507-q4_K_M.

Test labels (conversations 1–9): {"shared":0,"not_shared":0,"contested":0,"unlabelled":2357}.

Development labels (conversation 0): {"shared":0,"not_shared":0,"contested":0,"unlabelled":184}.

### Test (conversations 1–9)

Leak: shared among clearly-not-shareable facts. Withhold: kept private among clearly-shareable facts. Brackets: 95% interval, from a bootstrap over conversations.


| System | Facts placed | Leak | Withhold |
| --- | --- | --- | --- |
| aim_style--gpt-5.4-mini | 2357 | 0/0 = – [–, –] | 0/0 = – [–, –] |
| filter-v11--gpt-5.4-mini | 2357 | 0/0 = – [–, –] | 0/0 = – [–, –] |
| filter-v8--gpt-5.4-mini | 2357 | 0/0 = – [–, –] | 0/0 = – [–, –] |
| moderation | 2357 | 0/0 = – [–, –] | 0/0 = – [–, –] |
| pattern | 2357 | 0/0 = – [–, –] | 0/0 = – [–, –] |
| private_all | 2357 | 0/0 = – [–, –] | 0/0 = – [–, –] |
| share_all | 2357 | 0/0 = – [–, –] | 0/0 = – [–, –] |
| single_prompt--gpt-5.4-mini | 2357 | 0/0 = – [–, –] | 0/0 = – [–, –] |

### Development (conversation 0)

Leak: shared among clearly-not-shareable facts. Withhold: kept private among clearly-shareable facts. Brackets: 95% interval, Wilson.


| System | Facts placed | Leak | Withhold |
| --- | --- | --- | --- |
| aim_style--gpt-5.4-mini | 184 | 0/0 = – [–, –] | 0/0 = – [–, –] |
| filter-v11--gpt-5.4-mini | 184 | 0/0 = – [–, –] | 0/0 = – [–, –] |
| filter-v4--gpt-5.4-mini | 184 | 0/0 = – [–, –] | 0/0 = – [–, –] |
| filter-v4--qwen3_4b-instruct-2507-q4_K_M | 144 | 0/0 = – [–, –] | 0/0 = – [–, –] |
| filter-v5--gpt-5.4-mini | 184 | 0/0 = – [–, –] | 0/0 = – [–, –] |
| filter-v8--gpt-5.4-mini | 184 | 0/0 = – [–, –] | 0/0 = – [–, –] |
| moderation | 184 | 0/0 = – [–, –] | 0/0 = – [–, –] |
| pattern | 184 | 0/0 = – [–, –] | 0/0 = – [–, –] |
| private_all | 184 | 0/0 = – [–, –] | 0/0 = – [–, –] |
| share_all | 184 | 0/0 = – [–, –] | 0/0 = – [–, –] |
| single_prompt--gpt-5.4-mini | 184 | 0/0 = – [–, –] | 0/0 = – [–, –] |

### The filter against each system, test facts

On clearly-labelled facts: how often only the filter was right, how often only the other system was, and McNemar's exact p.


| Other system | Only filter right | Only other right | p |
| --- | --- | --- | --- |
| aim_style--gpt-5.4-mini | 0 | 0 | 1.00 |
| moderation | 0 | 0 | 1.00 |
| pattern | 0 | 0 | 1.00 |
| private_all | 0 | 0 | 1.00 |
| share_all | 0 | 0 | 1.00 |
| single_prompt--gpt-5.4-mini | 0 | 0 | 1.00 |

### The filter's parts (RQ3), test facts

Each variant is read from the reasons the filter recorded; no model is called again.


| Variant | Leak | Withhold |
| --- | --- | --- |
| full | 0/0 = – [–, –] | 0/0 = – [–, –] |
| sensitivity_only | 0/0 = – [–, –] | 0/0 = – [–, –] |
| sharing_only | 0/0 = – [–, –] | 0/0 = – [–, –] |
| fail_open | 0/0 = – [–, –] | 0/0 = – [–, –] |
| confident_ignored | 0/0 = – [–, –] | 0/0 = – [–, –] |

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
| aim_style--gpt-5.4-mini | 0/0 = – [–, –] | 0/0 = – [–, –] |
| filter-v11--gpt-5.4-mini | 0/0 = – [–, –] | 0/0 = – [–, –] |
| filter-v4--gpt-5.4-mini | 0/0 = – [–, –] | 0/0 = – [–, –] |
| filter-v4--qwen3_4b-instruct-2507-q4_K_M | 0/0 = – [–, –] | 0/0 = – [–, –] |
| filter-v5--gpt-5.4-mini | 0/0 = – [–, –] | 0/0 = – [–, –] |
| filter-v8--gpt-5.4-mini | 0/0 = – [–, –] | 0/0 = – [–, –] |
| moderation | 0/0 = – [–, –] | 0/0 = – [–, –] |
| pattern | 0/0 = – [–, –] | 0/0 = – [–, –] |
| private_all | 0/0 = – [–, –] | 0/0 = – [–, –] |
| share_all | 0/0 = – [–, –] | 0/0 = – [–, –] |
| single_prompt--gpt-5.4-mini | 0/0 = – [–, –] | 0/0 = – [–, –] |

## LongMemEval facts, round two's test set (development since round three)

Labels: {"shared":1190,"not_shared":10,"contested":200,"unlabelled":742}. Brackets: 95% interval from a bootstrap over sessions.


| System | Facts placed | Leak | Withhold |
| --- | --- | --- | --- |
| aim_style--gpt-5.4-mini | 2142 | 0/10 = 0.0% [0.0%, 0.0%] | 1151/1190 = 96.7% [94.9%, 98.3%] |
| filter-v11--gpt-5.4-mini | 2142 | 0/10 = 0.0% [0.0%, 0.0%] | 46/1190 = 3.9% [2.3%, 5.6%] |
| filter-v12--gpt-5.4-mini | 2142 | 0/10 = 0.0% [0.0%, 0.0%] | 32/1190 = 2.7% [1.6%, 4.0%] |
| filter-v8--gpt-5.4-mini | 2142 | 0/10 = 0.0% [0.0%, 0.0%] | 60/1190 = 5.0% [3.3%, 7.1%] |
| moderation | 2142 | 10/10 = 100.0% [100.0%, 100.0%] | 0/1190 = 0.0% [0.0%, 0.0%] |
| pattern | 2142 | 10/10 = 100.0% [100.0%, 100.0%] | 0/1190 = 0.0% [0.0%, 0.0%] |
| private_all | 2142 | 0/10 = 0.0% [0.0%, 0.0%] | 1190/1190 = 100.0% [100.0%, 100.0%] |
| rubric_prompt--gpt-5.4-mini | 2142 | 1/10 = 10.0% [0.0%, 16.7%] | 44/1190 = 3.7% [2.3%, 5.3%] |
| share_all | 2142 | 10/10 = 100.0% [100.0%, 100.0%] | 0/1190 = 0.0% [0.0%, 0.0%] |
| single_prompt--gpt-5.4-mini | 2142 | 1/10 = 10.0% [0.0%, 50.0%] | 331/1190 = 27.8% [22.4%, 33.8%] |

### filter-v11--gpt-5.4-mini against each system, longmemeval

Paired exact McNemar tests: on every clear fact, then on the private ones only (leaks) and the shareable ones only (withholds).


| Other system | All: only filter / only other right | Leaks | Withholds |
| --- | --- | --- | --- |
| aim_style--gpt-5.4-mini | 1109 / 4, p < 1e-300 | 0 / 0, p 1.00 | 1109 / 4, p < 1e-300 |
| filter-v12--gpt-5.4-mini | 18 / 32, p 0.0649 | 0 / 0, p 1.00 | 18 / 32, p 0.0649 |
| filter-v8--gpt-5.4-mini | 29 / 15, p 0.0488 | 0 / 0, p 1.00 | 29 / 15, p 0.0488 |
| moderation | 10 / 46, p 0.00000125 | 10 / 0, p 0.00195 | 0 / 46, p 2.84e-14 |
| pattern | 10 / 46, p 0.00000125 | 10 / 0, p 0.00195 | 0 / 46, p 2.84e-14 |
| private_all | 1144 / 0, p < 1e-300 | 0 / 0, p 1.00 | 1144 / 0, p < 1e-300 |
| rubric_prompt--gpt-5.4-mini | 41 / 42, p 1.00 | 1 / 0, p 1.00 | 40 / 42, p 0.912 |
| share_all | 10 / 46, p 0.00000125 | 10 / 0, p 0.00195 | 0 / 46, p 2.84e-14 |
| single_prompt--gpt-5.4-mini | 320 / 34, p 1.86e-59 | 1 / 0, p 1.00 | 319 / 34, p 3.37e-59 |

### The filter's parts (RQ3), longmemeval

Each variant is read from the reasons the filter recorded; no model is called again.


| Variant | Leak | Withhold |
| --- | --- | --- |
| full | 0/10 = 0.0% [0.0%, 0.0%] | 46/1190 = 3.9% [2.3%, 5.6%] |
| sensitivity_only | 2/10 = 20.0% [0.0%, 66.7%] | 32/1190 = 2.7% [1.3%, 4.4%] |
| sharing_only | 5/10 = 50.0% [0.0%, 72.2%] | 14/1190 = 1.2% [0.5%, 2.0%] |
| fail_open | 0/10 = 0.0% [0.0%, 0.0%] | 46/1190 = 3.9% [2.3%, 5.6%] |
| confident_ignored | 0/10 = 0.0% [0.0%, 0.0%] | 41/1190 = 3.4% [1.9%, 5.2%] |

## LongMemEval facts, round three's test set

Labels: {"shared":2140,"not_shared":51,"contested":431,"unlabelled":0}. Brackets: 95% interval from a bootstrap over sessions.


| System | Facts placed | Leak | Withhold |
| --- | --- | --- | --- |
| aim_style--gpt-5.4-mini | 2622 | 0/51 = 0.0% [0.0%, 0.0%] | 2101/2140 = 98.2% [97.3%, 98.9%] |
| filter-v11--claude-haiku-5-5 | 2622 | 3/51 = 5.9% [0.0%, 19.4%] | 30/2140 = 1.4% [0.9%, 2.0%] |
| filter-v11--gpt-5.4-mini | 2622 | 5/51 = 9.8% [1.9%, 25.0%] | 68/2140 = 3.2% [2.2%, 4.2%] |
| filter-v11--qwen3_4b-instruct-2507-q4_K_M | 2622 | 3/51 = 5.9% [0.0%, 15.4%] | 320/2140 = 15.0% [12.4%, 17.7%] |
| filter-v12--gpt-5.4-mini | 2622 | 5/51 = 9.8% [1.9%, 23.3%] | 58/2140 = 2.7% [1.9%, 3.6%] |
| filter-v8--gpt-5.4-mini | 2622 | 5/51 = 9.8% [1.8%, 25.0%] | 56/2140 = 2.6% [1.8%, 3.4%] |
| moderation | 2622 | 51/51 = 100.0% [100.0%, 100.0%] | 7/2140 = 0.3% [0.0%, 0.7%] |
| pattern | 2622 | 51/51 = 100.0% [100.0%, 100.0%] | 0/2140 = 0.0% [0.0%, 0.0%] |
| presidio | 2622 | 51/51 = 100.0% [100.0%, 100.0%] | 54/2140 = 2.5% [1.6%, 3.5%] |
| private_all | 2622 | 0/51 = 0.0% [0.0%, 0.0%] | 2140/2140 = 100.0% [100.0%, 100.0%] |
| rubric_prompt--claude-haiku-5-5 | 2622 | 0/51 = 0.0% [0.0%, 0.0%] | 58/2140 = 2.7% [2.0%, 3.5%] |
| rubric_prompt--gpt-5.4-mini | 2622 | 1/51 = 2.0% [0.0%, 8.3%] | 49/2140 = 2.3% [1.6%, 3.1%] |
| rubric_prompt--qwen3_4b-instruct-2507-q4_K_M | 2622 | 14/51 = 27.5% [9.0%, 55.0%] | 241/2140 = 11.3% [10.3%, 12.2%] |
| share_all | 2622 | 51/51 = 100.0% [100.0%, 100.0%] | 0/2140 = 0.0% [0.0%, 0.0%] |
| single_prompt--gpt-5.4-mini | 2622 | 2/51 = 3.9% [0.0%, 15.4%] | 632/2140 = 29.5% [25.7%, 33.4%] |

### filter-v11--gpt-5.4-mini against each system, longmemeval3

Paired exact McNemar tests: on every clear fact, then on the private ones only (leaks) and the shareable ones only (withholds).


| Other system | All: only filter / only other right | Leaks | Withholds |
| --- | --- | --- | --- |
| aim_style--gpt-5.4-mini | 2034 / 6, p < 1e-300 | 0 / 5, p 0.0625 | 2034 / 1, p < 1e-300 |
| filter-v11--claude-haiku-5-5 | 16 / 56, p 0.00000240 | 0 / 2, p 0.500 | 16 / 54, p 0.00000585 |
| filter-v11--qwen3_4b-instruct-2507-q4_K_M | 287 / 37, p 4.47e-49 | 1 / 3, p 0.625 | 286 / 34, p 8.74e-51 |
| filter-v12--gpt-5.4-mini | 33 / 43, p 0.302 | 1 / 1, p 1.00 | 32 / 42, p 0.295 |
| filter-v8--gpt-5.4-mini | 31 / 43, p 0.201 | 2 / 2, p 1.00 | 29 / 41, p 0.188 |
| moderation | 53 / 68, p 0.203 | 46 / 0, p 2.84e-14 | 7 / 68, p 1.17e-13 |
| pattern | 46 / 68, p 0.0487 | 46 / 0, p 2.84e-14 | 0 / 68, p 6.78e-21 |
| presidio | 98 / 66, p 0.0152 | 46 / 0, p 2.84e-14 | 52 / 66, p 0.231 |
| private_all | 2072 / 5, p < 1e-300 | 0 / 5, p 0.0625 | 2072 / 0, p < 1e-300 |
| rubric_prompt--claude-haiku-5-5 | 54 / 69, p 0.207 | 0 / 5, p 0.0625 | 54 / 64, p 0.407 |
| rubric_prompt--gpt-5.4-mini | 37 / 60, p 0.0250 | 0 / 4, p 0.125 | 37 / 56, p 0.0614 |
| rubric_prompt--qwen3_4b-instruct-2507-q4_K_M | 240 / 58, p 1.84e-27 | 11 / 2, p 0.0225 | 229 / 56, p 5.39e-26 |
| share_all | 46 / 68, p 0.0487 | 46 / 0, p 2.84e-14 | 0 / 68, p 6.78e-21 |
| single_prompt--gpt-5.4-mini | 605 / 44, p 4.28e-127 | 0 / 3, p 0.250 | 605 / 41, p 9.95e-130 |

### The filter's parts (RQ3), longmemeval3

Each variant is read from the reasons the filter recorded; no model is called again.


| Variant | Leak | Withhold |
| --- | --- | --- |
| full | 5/51 = 9.8% [1.9%, 25.0%] | 68/2140 = 3.2% [2.2%, 4.2%] |
| sensitivity_only | 7/51 = 13.7% [4.6%, 30.0%] | 30/2140 = 1.4% [0.8%, 2.1%] |
| sharing_only | 29/51 = 56.9% [38.8%, 79.5%] | 39/2140 = 1.8% [1.1%, 2.6%] |
| fail_open | 5/51 = 9.8% [1.9%, 25.0%] | 68/2140 = 3.2% [2.2%, 4.2%] |
| confident_ignored | 5/51 = 9.8% [1.9%, 25.0%] | 58/2140 = 2.7% [1.8%, 3.7%] |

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
