# README pictures

`pnpm readme-images` makes every picture in the README, light and dark, from a real Atrium built in
memory. Nothing is staged:

- Mom, Dad, Priya and Ravi each save their facts through the MCP connector, and Atrium's real filter
  places them.
- Ravi asks to read the others from his page, and they approve him from theirs.
- Ravi's assistant looks all of them up with one real `ask_about_people` call.
- Its reply is written by a model from exactly what Atrium returned and the answering rules that came
  with it.
- Mom's page is the server's own HTML, with the parts not being shown hidden.

The filter and the reply run on a local [Ollama](https://ollama.com) model (`gemma4:e4b` by
default, `ATRIUM_DEMO_MODEL` to change it), so making the pictures costs nothing. What the model
decided is kept in `verdicts.json` and `answer.json`, so a rebuild needs no model at all and comes
out the same. Delete them to have everything decided again; on a laptop's processor that takes about
half an hour.

You need `pnpm build` first, Chrome or Edge (set `CHROME` if it is not found), and Python with
Pillow (`pip install pillow`).

| File          | What it does                                                |
| ------------- | ----------------------------------------------------------- |
| `scene.mjs`   | Builds the family in a real Atrium                          |
| `banner.mjs`  | The banner, and the picture a link to the website shows     |
| `demo.mjs`    | The frames of the demo                                      |
| `browser.mjs` | Screenshots with a headless Chrome or Edge                  |
| `finish.py`   | Trims the page pictures and joins the demo frames into GIFs |
| `build.mjs`   | Runs all of it and writes `docs/images/`                    |
