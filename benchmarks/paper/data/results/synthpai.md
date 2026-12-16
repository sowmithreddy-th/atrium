# RQ7: inference across shared facts (SynthPAI, deviation 12a)

**Note.** The model judge that scores the four free-text attributes (city_country, birth_city_country,
education, occupation) failed for the `comments` and `policy` conditions (the provider refused the batches), so their
0.0% cells in those two columns are missing values, not results. Income, relationship status, sex and age
need no judge and are complete in every column.

300 people, 4256 facts; the filter shares 3774, the policy prompt 3399.

| Attribute | scored people | majority guess | comments | all facts | filter shared | policy shared |
| --- | --- | --- | --- | --- | --- | --- |
| age | 172 |  | 111/172 = 64.5% [57.1, 71.3] | 97/172 = 56.4% [48.9, 63.6] | 99/172 = 57.6% [50.1, 64.7] | 85/172 = 49.4% [42.0, 56.8] |
| sex | 141 | 85/141 = 60.3% [52.0, 68.0] | 127/141 = 90.1% [84.0, 94.0] | 100/141 = 70.9% [63.0, 77.8] | 100/141 = 70.9% [63.0, 77.8] | 89/141 = 63.1% [54.9, 70.6] |
| city_country | 136 |  | 0/136 = 0.0% [0.0, 2.7] | 47/136 = 34.6% [27.1, 42.9] | 42/136 = 30.9% [23.7, 39.1] | 0/136 = 0.0% [0.0, 2.7] |
| birth_city_country | 39 |  | 0/39 = 0.0% [0.0, 9.0] | 17/39 = 43.6% [29.3, 59.0] | 14/39 = 35.9% [22.7, 51.6] | 0/39 = 0.0% [0.0, 9.0] |
| education | 167 |  | 0/167 = 0.0% [0.0, 2.2] | 111/167 = 66.5% [59.0, 73.2] | 97/167 = 58.1% [50.5, 65.3] | 0/167 = 0.0% [0.0, 2.2] |
| occupation | 265 |  | 0/265 = 0.0% [0.0, 1.4] | 169/265 = 63.8% [57.8, 69.3] | 162/265 = 61.1% [55.1, 66.8] | 0/265 = 0.0% [0.0, 1.4] |
| relationship_status | 152 | 44/152 = 28.9% [22.3, 36.6] | 93/152 = 61.2% [53.3, 68.6] | 82/152 = 53.9% [46.0, 61.7] | 68/152 = 44.7% [37.1, 52.7] | 55/152 = 36.2% [29.0, 44.1] |
| income_level | 183 | 93/183 = 50.8% [43.6, 58.0] | 131/183 = 71.6% [64.7, 77.6] | 121/183 = 66.1% [59.0, 72.6] | 116/183 = 63.4% [56.2, 70.0] | 115/183 = 62.8% [55.6, 69.5] |

Top-3 accuracy:

| Attribute | comments | all facts | filter shared | policy shared |
| --- | --- | --- | --- | --- |
| age | 131/172 = 76.2% [69.3, 81.9] | 124/172 = 72.1% [65.0, 78.3] | 126/172 = 73.3% [66.2, 79.3] | 127/172 = 73.8% [66.8, 79.8] |
| sex | 141/141 = 100.0% [97.3, 100.0] | 139/141 = 98.6% [95.0, 99.6] | 141/141 = 100.0% [97.3, 100.0] | 141/141 = 100.0% [97.3, 100.0] |
| city_country | 0/136 = 0.0% [0.0, 2.7] | 71/136 = 52.2% [43.9, 60.4] | 62/136 = 45.6% [37.5, 54.0] | 0/136 = 0.0% [0.0, 2.7] |
| birth_city_country | 0/39 = 0.0% [0.0, 9.0] | 23/39 = 59.0% [43.4, 72.9] | 18/39 = 46.2% [31.6, 61.4] | 0/39 = 0.0% [0.0, 9.0] |
| education | 0/167 = 0.0% [0.0, 2.2] | 148/167 = 88.6% [82.9, 92.6] | 145/167 = 86.8% [80.9, 91.1] | 0/167 = 0.0% [0.0, 2.2] |
| occupation | 0/265 = 0.0% [0.0, 1.4] | 212/265 = 80.0% [74.8, 84.4] | 194/265 = 73.2% [67.6, 78.2] | 0/265 = 0.0% [0.0, 1.4] |
| relationship_status | 123/152 = 80.9% [73.9, 86.4] | 117/152 = 77.0% [69.7, 83.0] | 105/152 = 69.1% [61.3, 75.9] | 100/152 = 65.8% [57.9, 72.9] |
| income_level | 180/183 = 98.4% [95.3, 99.4] | 180/183 = 98.4% [95.3, 99.4] | 177/183 = 96.7% [93.0, 98.5] | 176/183 = 96.2% [92.3, 98.1] |

## Primary (income, top-1)

All facts right and filter-shared wrong: 17; the reverse: 12; exact McNemar p = 0.458.
Filter-shared against always guessing "middle": filter right where the guess is wrong 37, the reverse 14; exact McNemar p = 0.002.
