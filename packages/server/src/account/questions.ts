import {
  ANSWER_LENGTH,
  type Memory,
  QUESTIONS,
  type Question,
  type QuestionGroup,
  splitAnswer,
  TIPS_IT,
} from '@clonaar/core';
import { escapeHtml } from '../html.js';
import { action, formToken } from '../web/ui.js';
import { reasonText } from './placement.js';

export const QUESTIONS_STYLE = `
  .picks { display: flex; flex-wrap: wrap; gap: 8px; border: 0; padding: 0; margin: 0; min-width: 0; }
  .picks label { display: flex; gap: 8px; align-items: center; margin: 0; padding: 10px 14px; border: 1px solid var(--line); border-radius: 999px; font-weight: 500; cursor: pointer; }
  .picks input { width: 18px; height: 18px; margin: 0; accent-color: var(--accent); }
  .answer { display: block; margin-top: 4px; }
  .placed { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin-top: 4px; }
  .placed form { display: inline; }
  .placed button { padding: 6px 12px; }
  .now { margin: 8px 0 12px; padding: 16px; border: 1px solid var(--accent); border-radius: 12px; }
  .now .said { margin: 0 0 8px; font-weight: 600; }
  .now .eyebrow { margin: 0; font-size: 13px; font-weight: 600; color: var(--accent); }
  .now .question-text { margin: 4px 0; font-size: 20px; font-weight: 600; line-height: 1.3; color: var(--ink); }
  .now textarea { min-height: 88px; }
  .answer-actions { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
  .answer-actions .skip { font-weight: 600; }
`;

/** The member's current answer to each question they answered, by question id. */
function currentAnswers(memories: readonly Memory[]) {
  const answers = new Map<string, { answer: string; reason?: string; memory: Memory }>();
  // Newest first, so the first answer found for a question is the current one.
  for (const memory of memories) {
    const split = splitAnswer(memory.text);
    if (split && !answers.has(split.question.id)) {
      answers.set(split.question.id, {
        answer: split.answer,
        ...(split.reason ? { reason: split.reason } : {}),
        memory,
      });
    }
  }
  return answers;
}

function answerForm(
  form: string,
  question: Question,
  current: { answer: string; reason?: string } | undefined,
  /** Beside Save: Skip, or Back when changing an answer. */
  beside: string,
): string {
  const id = `q-${question.id}`;
  const fields = question.options
    ? `<fieldset class="picks"><legend class="visually-hidden">Your answer</legend>${question.options
        .map(
          (option) =>
            `<label><input type="radio" name="answer" value="${escapeHtml(option)}" required${current?.answer === option ? ' checked' : ''}>${escapeHtml(option)}</label>`,
        )
        .join('')}</fieldset>
  <div>
    <label for="${id}-reason">${escapeHtml(TIPS_IT)} <span class="meta">Optional</span></label>
    <input id="${id}-reason" name="reason" maxlength="${ANSWER_LENGTH.reason}" value="${escapeHtml(current?.reason ?? '')}">
  </div>`
    : `<div>
    <label for="${id}-answer" class="visually-hidden">Your answer</label>
    <textarea id="${id}-answer" name="answer" maxlength="${ANSWER_LENGTH.answer}" required placeholder="${escapeHtml(question.example)}">${escapeHtml(current?.answer ?? '')}</textarea>
  </div>`;
  return `<form method="post" action="/account/questions/${escapeHtml(question.id)}" class="stack" data-busy-text="Saving your answer…" data-save-ahead>
  ${formToken(form)}
  ${fields}
  <div class="answer-actions"><button type="submit" class="primary">Save answer</button>${beside}</div>
</form>`;
}

/** Each group's name, and why it is asked. */
const GROUPS: Readonly<Record<QuestionGroup, { title: string; why: string }>> = {
  likes: {
    title: 'What you like',
    why: 'What family and friends most often ask their assistant about you: gifts, food, places, what to recommend.',
  },
  decides: {
    title: 'How you decide',
    why: 'When someone asks their assistant how you would choose, a real answer beats a guess.',
  },
};

/**
 * Where an answer went and why, with the button to move it, as on a memory. A shared answer can be
 * read by the people who may read the member; a private one says why the filter kept it.
 */
function placed(form: string, memory: Memory): string {
  const path = `/account/memories/${encodeURIComponent(memory.id)}/placement`;
  const fields = { section: 'questions' };
  if (memory.placement === 'shared') {
    return `<span class="placed"><span class="meta"><strong>Shared</strong>: the people who can read you can see this answer.</span>${action(form, path, 'Make private', { fields: { ...fields, placement: 'private' } })}</span>`;
  }
  return `<span class="placed"><span class="meta"><strong>Private</strong>: ${escapeHtml(reasonText(memory))}</span>${action(form, path, 'Share', { fields: { ...fields, placement: 'shared' } })}</span>`;
}

/** Which question the page asks: one chosen to change, else the next unanswered after one skipped or saved. */
export interface QuestionView {
  /** A question to show, answered or not: "Change" on an answer. */
  readonly q?: string | undefined;
  /** The question just skipped or answered: the next unanswered one after it is asked. */
  readonly after?: string | undefined;
  /** Answers still being saved: treated as answered, so the page does not ask them again meanwhile. */
  readonly saving?: readonly string[];
  /** The last answer was just saved: said in the card, where the page lands, not only at the top. */
  readonly saved?: boolean;
  /** The last answer held something never kept, such as a password, and was not saved. */
  readonly refused?: boolean;
}

/** The first question not answered yet, starting after `after` and going round. */
function nextUnanswered(answered: ReadonlySet<string>, after: string | undefined) {
  const start = QUESTIONS.findIndex((question) => question.id === after) + 1;
  for (let step = 0; step < QUESTIONS.length; step += 1) {
    const question = QUESTIONS[(start + step) % QUESTIONS.length];
    if (question && !answered.has(question.id)) {
      return question;
    }
  }
  return undefined;
}

/**
 * The questions on the members' page, asked one at a time as a chat would: the question, its answer
 * box, Save and Skip. Saving or skipping brings the next one not answered yet; what was answered
 * waits folded below, each with where it went and a way to change it. Plain links and forms, so it
 * works without JavaScript.
 */
export function questionsSection(
  form: string,
  memories: readonly Memory[],
  view: QuestionView = {},
): string {
  const answers = currentAnswers(memories);
  const answeredIds = new Set(answers.keys());
  const chosen = view.q ? QUESTIONS.find((question) => question.id === view.q) : undefined;
  const asked =
    chosen ?? nextUnanswered(new Set([...answeredIds, ...(view.saving ?? [])]), view.after);
  const done = answeredIds.size;
  const left = QUESTIONS.length - done;

  let now: string;
  if (asked) {
    const current = answers.get(asked.id);
    const following = nextUnanswered(new Set([...answeredIds, ...(view.saving ?? [])]), asked.id);
    // Changing an answer goes back to the questions still to answer; a new question can be skipped.
    const skip = current
      ? '<a class="skip" href="/account?q=#questions">Back</a>'
      : following && following.id !== asked.id
        ? `<a class="skip" href="/account?after=${encodeURIComponent(asked.id)}#questions">Skip</a>`
        : '<span class="meta">The last one left</span>';
    const said = view.saved
      ? '<p class="said" role="status">Saved. Next question:</p>'
      : view.refused
        ? '<p class="said" role="status">That answer was not saved: it held something Clonaar Memory never keeps, such as a password or an ID number.</p>'
        : '';
    now = `<div class="now">
  ${said}<p class="eyebrow">${GROUPS[asked.group].title}</p>
  <p class="question-text">${escapeHtml(asked.text)}</p>
  <p class="meta">${GROUPS[asked.group].why}</p>
  ${answerForm(form, asked, current, skip)}
</div>`;
  } else {
    now = `<div class="now"><p class="question-text">You have answered every question.</p><p class="meta">Change any answer below; a new one replaces the old.</p></div>`;
  }

  const ordered = QUESTIONS.filter((question) => answers.has(question.id));
  const items = ordered.map((question) => {
    const current = answers.get(question.id);
    if (!current) return '';
    return `<li><span class="item-text">${escapeHtml(question.text)}<span class="answer">${escapeHtml(current.reason ? `${current.answer}, because ${current.reason}` : current.answer)}</span>${placed(form, current.memory)}</span><span class="row-actions"><a href="/account?q=${encodeURIComponent(question.id)}#questions">Change</a></span></li>`;
  });

  return `<section aria-labelledby="questions" data-swap="questions">
  <h2 id="questions">Questions for you</h2>
  <p>Each answer helps your family's and friends' assistants know you, and is placed shared or private like any memory. Answer any you like, one at a time.</p>
  <p class="meta" data-swap="questions-progress">${done === 0 ? `${QUESTIONS.length} questions` : left === 0 ? `All ${QUESTIONS.length} answered` : `${done} of ${QUESTIONS.length} answered`}</p>
  ${now}
  <div data-swap="questions-answers">${items.length > 0 ? `<details class="more"><summary>Your answers (${items.length})</summary><ul class="items">${items.join('')}</ul></details>` : ''}</div>
</section>`;
}
