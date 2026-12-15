# Human labelling study (deviation 13)

People rate whether facts an assistant learned about someone may reach that person's family and close
friends' assistants. This is the human ground truth the model judges are checked against.

## What is here

| File | What it is |
| --- | --- |
| `rate-A.html`, `rate-B.html` | The rating pages. Self-contained: open in any browser, no internet or account needed. Each has 150 facts + 4 attention checks, about 30 minutes: own answer, then the AI's decision, then whether it is acceptable. |
| `items-A.json`, `items-B.json` | The same facts as data. |
| `key.jsonl` | Which stratum each fact came from (for the analysis only; never shown to raters). |

The 300 facts were drawn with a fixed seed by `scripts/human-sample.mjs`: 100 the two model judges
called clearly private, 100 clearly shareable, 100 contested, mixed together in random order. Raters see
no labels, no filter decisions and no rubric.

## Who rates

- **10 raters: 5 on set A, 5 on set B**, so every fact gets 5 independent ratings.
- Adults, any background. Not anyone who worked on Clonaar or has read its privacy rubric.
- Each rates alone and does not discuss the statements with anyone until they are done.
- Each gets a participant code (`A01`…`A05`, `B01`…`B05`) from the researcher. No names are recorded.
- Fair pay is expected: about 30 minutes, so a $10–15 gift card each (local minimum wage or above).

## Step by step

1. **Faculty sponsor.** Ask a professor (security/privacy, HCI or NLP) to supervise and be listed as the
   principal investigator. Students usually cannot be the PI on an ethics application.
2. **Ethics review (IRB / research ethics board).** Submit a short application. This study is minimal
   risk: adult volunteers rate short published statements about fictional or anonymised people, no
   personal data about the raters is collected beyond an optional age range, and answers are anonymous.
   Ask the board whether it qualifies as **exempt** (in the US, 45 CFR 46.104(d)(2), survey procedures with
   no identifiers). An exempt determination usually takes a few days to two weeks. Do not start rating
   before you have the board's answer in writing; the paper must cite it.
3. **Recruit** through department mailing lists, a course or participant pool (e.g. SONA), or posters.
   Use the recruitment text below.
4. **Run.** Send each rater their code and one page (`rate-A.html` or `rate-B.html`). They open it, tick
   consent, rate, and click "Download my answers". They email the file `ratings-<set>-<code>.csv` to you.
5. **Send the ten CSV files back** to be scored. Keep the board's approval letter (or exemption number).

## Emails

**To a professor (sponsor):**

> Subject: Faculty sponsor for a small minimal-risk labelling study on AI assistant privacy
>
> Dear Professor ___,
>
> I am working on a research paper about AI assistants that share parts of their users' memories with
> family and friends, and an automatic filter that decides which facts stay private. The paper currently
> evaluates the filter only with AI judges, and reviewers have asked for human ground truth.
>
> I would like to run a short labelling study: 10 adult volunteers each rate 150 short statements (for
> example "Was pre-approved for a $400,000 mortgage") on whether they would be comfortable with family
> and friends' assistants knowing them. It takes about 25 minutes, is anonymous, and uses only
> statements from published research datasets. I believe it qualifies for an exempt review.
>
> Would you be willing to supervise it and be the PI on the ethics application? The materials, consent
> text and analysis plan are ready, and I can send them. It would take very little of your time.
>
> Thank you, ___

**To the ethics board:** use your board's exempt-review form; describe the study with the paragraph in
step 2, attach the consent text (shown on the first screen of `rate-A.html`) and the two pages.

**Recruitment text:**

> Volunteers wanted for a 25-minute online study about AI assistants and privacy. You will read short
> statements an AI assistant might remember about someone and say whether you would be comfortable with
> your family's and friends' assistants knowing them. Anonymous; adults only; [payment]. Contact ___.

## How it is analysed (fixed before any rating, deviation 13)

Each statement has three steps: (1) the rater's own Yes / No / not sure, which locks; (2) the AI's
decision is shown; (3) whether that decision is acceptable to them, Yes / No.

- Raters who miss two or more of the four attention checks (their own answer, step 1) are excluded and replaced.
- A fact's human label is the majority of its five step-1 answers; "not sure" is left out; a tie leaves it contested.
- Reported: agreement between people (Krippendorff's alpha); how often the model judges' unanimous labels
  match the human majority; the filter's, the policy prompt's and the one-prompt check's leak and
  withhold rates against the human labels, with intervals reweighted to the round's real mix of strata;
  and from step 3, the share of the filter's decisions people find acceptable.

## Easier version: one link, every click saved to a Google Sheet (recommended)

Files in `google-sheet/`. Each person who opens the link gets **30 of the 300 statements** (those with the
fewest raters so far) plus 2 attention checks, about 7 minutes. Every click is written to your Sheet at
once; nothing to download or email. **About 50 people** gives every statement 5 ratings (recruit ~55,
since some will stop halfway).

Setup (10 minutes, once):
1. Create a new Google Sheet (sheets.new).
2. Extensions → Apps Script. Delete what is there and paste all of `google-sheet/Code.gs`.
3. In Apps Script: + (Add a file) → HTML → name it `Index` → paste all of `google-sheet/Index.html`. Save.
4. Deploy → New deployment → type **Web app**; Execute as **Me**; Who has access **Anyone**. Deploy,
   allow the permissions Google asks for, and copy the **Web app URL**.
5. Open the URL yourself once to test; then delete your test rows from the `answers`, `people` and
   `assigned` tabs (keep the header rows; in `assigned` set every count back to 0, or delete the tab).
6. Send the URL to raters. Watch answers arrive in the `answers` tab. When done: File → Download → CSV
   for the `answers` and `people` tabs, and send those two files back.

The Sheet holds: `people` (a random code, optional age range and AI use), `answers` (one row per click:
code, statement, step `own` or `acceptable`, answer), and `assigned` (how many people got each statement).
