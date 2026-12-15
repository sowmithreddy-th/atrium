# Technical report

[`clonaar-memory.tex`](clonaar-memory.tex) is the technical report on Clonaar Memory: its design, the
placement filter, and how both were tested. References are in [`references.bib`](references.bib).

The filter's results come from [the study](../../benchmarks/paper): facts from LoCoMo and LongMemEval,
labelled by a panel of models checked against human ratings, scored in pre-registered rounds, with
six comparison systems and an adaptive attacker. Every number in the report is in the study's
[report](../../benchmarks/paper/data/results/report-gpt-claude.md) or its attack attempts. The rule
tests come from the [placement](../../benchmarks/placement) and [leak](../../benchmarks/leak)
benchmarks and the server's [leak test](../../packages/server/src/leak.test.ts).

The figures are drawn by [`figures/make_figures.py`](figures/make_figures.py) (any Python with
matplotlib) from those results.

## Building the PDF

With [Docker](https://www.docker.com), from this folder:

```sh
docker run --rm -v "$PWD:/work" -w /work texlive/texlive:latest-small \
  latexmk -pdf -interaction=nonstopmode -halt-on-error clonaar-memory.tex
```

Or with a local TeX Live: `latexmk -pdf clonaar-memory.tex`. CI builds the report on every change.
