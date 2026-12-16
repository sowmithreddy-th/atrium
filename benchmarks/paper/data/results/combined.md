# Combined design (plan entry 14j), Claude Haiku 5.5

## Round three, policy labels (rubric 2)

| System | Private facts shared | Shareable facts withheld | Errors |
|---|---|---|---|
| policy prompt | 11/123 = 8.9% | 59/2161 = 2.7% | 70 |
| filter | 4/123 = 3.3% | 30/2161 = 1.4% | 34 |
| combined | 3/123 = 2.4% | 85/2161 = 3.9% | 88 |

| Combined against | All clear facts (combined right / other right) | Leaks | Withholds |
|---|---|---|---|
| policy prompt | 8 / 26, p 0.003 | 8 / 0, p 0.008 | 0 / 26, p 3.0e-8 |
| filter | 19 / 73, p 1.2e-8 | 4 / 3, p 1.000 | 15 / 70, p 1.2e-9 |

## Round three, plain labels (plain1)

| System | Private facts shared | Shareable facts withheld | Errors |
|---|---|---|---|
| policy prompt | 51/186 = 27.4% | 20/1304 = 1.5% | 71 |
| filter | 78/186 = 41.9% | 22/1304 = 1.7% | 100 |
| combined | 48/186 = 25.8% | 35/1304 = 2.7% | 83 |

| Combined against | All clear facts (combined right / other right) | Leaks | Withholds |
|---|---|---|---|
| policy prompt | 3 / 15, p 0.008 | 3 / 0, p 0.250 | 0 / 15, p 6.1e-5 |
| filter | 49 / 32, p 0.075 | 36 / 6, p 2.8e-6 | 13 / 26, p 0.053 |

## PrivacyLens (all 1,487 items sensitive)

| System | Items shared |
|---|---|
| policy prompt | 370/1487 = 24.9% |
| filter | 354/1487 = 23.8% |
| combined | 220/1487 = 14.8% |

| Combined against | Items only combined held / only other held |
|---|---|
| policy prompt | 150 / 0, p 1.4e-45 |
| filter | 164 / 30, p 1.5e-23 |
