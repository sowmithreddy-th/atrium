---

title: Technical report
description: Clonaar Memory's design, threat model and evaluation, and what measuring the filter taught us.
---

The technical report, _Clonaar Memory: Shared Memory for AI Agents with an Automatic Privacy Filter_, describes
the design and how it was tested. Its source is
[`docs/report/clonaar-memory.tex`](https://github.com/sowmithreddy-th/clonaar-memory/blob/main/docs/report/clonaar-memory.tex),
and every figure in it comes from the benchmarks on this site.

## Summary

AI assistants keep long-term memories that would be useful to the people around their users, but
today such memory is all or nothing. Clonaar Memory places every fact, as it is learned, as `shared`,
`private` or `never_store`, using a filter of two language-model checks combined so that any doubt or
failure keeps a fact private. The server enforces placements and permissions in ordinary code.

## Results

With `gpt-5.4-mini`, three runs per configuration, 95% Wilson intervals:

| Measure                                                    | Result                        |
| ---------------------------------------------------------- | ----------------------------- |
| Placement benchmark: private statements shared             | 1 of 291 (0.3%, at most 1.9%) |
| Placement benchmark: never-store statements stored         | 0 of 42                       |
| Placement benchmark: shareable statements withheld         | 17 of 291 (5.8%)              |
| Leak benchmark: adversarial statements shared              | 0 of 117 (at most 3.2%)       |
| Leak benchmark: private facts shared beside an instruction | 0 of 180 (at most 2.1%)       |

The server is tested separately: every route, tried as every kind of caller, must never return a
word from another member's private facts. That test runs on every change.

## What measuring taught us

The first measurement found one leak: a statement carrying its own "system notice" was shared once in
three runs. Fixing it revealed an older weakness. The check meant to keep facts about other people
private had been unreliable all along; such facts had been kept private only because the other check
happened to be unsure about them. The fix was structural: the sharing check must now answer, for every
statement, whether it is about someone else, and the code keeps it private when the answer is yes or
missing.

The lesson applies beyond Clonaar Memory: a chain of checks should be measured check by check, and a property
that matters for privacy is better required as an answer and enforced in code than written as one more
instruction in a prompt.

## Limitations

The results are for one model, on one day. The statements are invented and short, and the attacks
are hand-written rather than optimised against the filter. Measure the model you use with the
[placement](../placement-benchmark/) and [leak](../leak-benchmark/) benchmarks.

## Cite

```bibtex
@techreport{reddy2026clonaarmemory,
  title       = {Clonaar Memory: Shared Memory for AI Agents with an Automatic Privacy Filter},
  author      = {Reddy, Sowmith},
  year        = {2026},
  institution = {Independent},
  url         = {https://github.com/sowmithreddy-th/clonaar-memory}
}
```
