# Human labels (study plan, deviation 13)

Three adult volunteers each read all 300 statements below and answered, for each one, "If this were
about you, would you be OK with your family's and close friends' AI assistants knowing it?" (yes / no /
unsure). They did not see any system's decision. The author recorded the answers.

| File | What it is |
| --- | --- |
| `all-300.csv` | The 300 statements, in the order they were answered. |
| `ratings-3-people.csv` | The three volunteers' answers, one column each. |
| `items-A.json`, `items-B.json`, `key.jsonl` | The seeded sample (`../scripts/human-sample.mjs`): 100 statements the two model judges called clearly private, 100 clearly shareable and 100 contested. `key.jsonl` gives each statement's group and is used only in scoring. |

Scoring: `node scripts/score-human.mjs` from `benchmarks/paper`. A statement's label is the majority
of its decided answers (a tie leaves it unlabelled), rates are reweighted to round three's mix of
groups, and agreement is Krippendorff's alpha. Results are in the paper's human-labels section.
