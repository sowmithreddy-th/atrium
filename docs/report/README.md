# Technical report

[`clonaar-memory.tex`](clonaar-memory.tex) is the technical report on Clonaar Memory: its design, the placement filter, and how
both were tested, including what the measurements taught us. References are in
[`references.bib`](references.bib).

Every figure in the report comes from the [placement](../../benchmarks/placement) and
[leak](../../benchmarks/leak) benchmarks, run with `--split all --repeat 3`, and from the server's
[leak test](../../packages/server/src/leak.test.ts). The hosted-model figures were measured before the
pattern check for secrets was added; the report explains why they still hold. The local-model figures are
one run each, from the [choose-a-model guide](../../website/src/content/docs/guides/choose-a-model.md).

## Building the PDF

With [Docker](https://www.docker.com), from this folder:

```sh
docker run --rm -v "$PWD:/work" -w /work texlive/texlive:latest-small \
  latexmk -pdf -interaction=nonstopmode -halt-on-error clonaar-memory.tex
```

Or with a local TeX Live: `latexmk -pdf clonaar-memory.tex`. CI builds the report on every change.
