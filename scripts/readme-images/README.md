# README pictures

`pnpm readme-images` makes every picture in the README, light and dark, from a real Clonaar Memory built in
memory. Nothing is staged:

- Arun (Ravi's dad), Sam and Lena each save their facts through the MCP connector, and Clonaar Memory's real filter places
  them.
- Ravi asks to read them from his page, and they approve him from theirs.
- For each of Ravi's two questions (where to eat, how to fit exercise in), his assistant looks up
  everyone in it with one real `ask_about_people` call.
- Each reply is written by a model from exactly what Clonaar Memory returned and the answering rules that
  came with it.
- Arun's page (Ravi's dad) is the server's own HTML, with the parts not being shown hidden.

With `OPENAI_API_KEY` set, the filter runs on `gpt-5.4-mini`, the model a real Clonaar Memory uses, and the
replies on `gpt-5.4`, standing in for each person's own assistant: a few cents a run. Without a key,
both run on a local [Ollama](https://ollama.com) model (`gemma4:e4b`), which costs nothing but takes
about half an hour on a laptop's processor. `CLONAAR_DEMO_MODEL` and `CLONAAR_DEMO_ANSWER_MODEL` pick
other models. What the models decided is kept in `verdicts.json` and `answer.json`, so a rebuild
needs no model at all and comes out the same. Delete them to have everything decided again.

You need `pnpm build` first, Chrome or Edge (set `CHROME` if it is not found), and Python with
Pillow (`pip install pillow`).

| File          | What it does                                                |
| ------------- | ----------------------------------------------------------- |
| `scene.mjs`   | Builds Ravi's people in a real Clonaar Memory               |
| `banner.mjs`  | The banner, and the picture a link to the website shows     |
| `demo.mjs`    | The frames of the demo                                      |
| `browser.mjs` | Screenshots with a headless Chrome or Edge                  |
| `finish.py`   | Trims the page pictures and joins the demo frames into GIFs |
| `build.mjs`   | Runs all of it and writes `docs/images/`                    |
