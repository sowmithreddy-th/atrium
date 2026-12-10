import {
  ANSWER_LENGTH,
  DECISION_QUESTIONS,
  type DecisionQuestion,
  type Memory,
  splitAnswer,
  TIPS_IT,
} from '@atrium-ai/core';
import { escapeHtml } from '../html.js';
import { formToken, shortList } from '../web/ui.js';

export const QUESTIONS_STYLE = `
  .picks { display: flex; flex-wrap: wrap; gap: 8px; border: 0; padding: 0; margin: 0; min-width: 0; }
  .picks label { display: flex; gap: 8px; align-items: center; margin: 0; padding: 10px 14px; border: 1px solid var(--line); border-radius: 999px; font-weight: 500; cursor: pointer; }
  .picks input { width: 18px; height: 18px; margin: 0; accent-color: var(--accent); }
  .answer { display: block; margin-top: 4px; }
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
  question: DecisionQuestion,
  current: { answer: string; reason?: string } | undefined,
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
  return `<form method="post" action="/account/questions/${escapeHtml(question.id)}" class="stack" data-busy-text="Saving your answer…">
  ${formToken(form)}
  ${fields}
  <div><button type="submit" class="primary">Save answer</button></div>
</form>`;
}

/** The "How you decide" section of the members' page. */
/** How many questions show before "Show more". */
const QUESTIONS_SHOWN = 3;

export function questionsSection(form: string, memories: readonly Memory[]): string {
  const answers = currentAnswers(memories);
  // The ones still to answer come first: they are what the section asks for.
  const ordered = [
    ...DECISION_QUESTIONS.filter((question) => !answers.has(question.id)),
    ...DECISION_QUESTIONS.filter((question) => answers.has(question.id)),
  ];
  const items = ordered.map((question) => {
    const current = answers.get(question.id);
    const shown = current
      ? `<span class="answer">${escapeHtml(current.reason ? `${current.answer}, because ${current.reason}` : current.answer)}</span><span class="meta">${current.memory.placement === 'shared' ? 'Shared' : 'Private'}</span>`
      : '<span class="meta">Not answered yet</span>';
    return `<li><span class="item-text">${escapeHtml(question.text)}${shown}<details class="more"><summary>${current ? 'Change your answer' : 'Answer'}</summary>${answerForm(form, question, current)}</details></span></li>`;
  });
  return `<section aria-labelledby="decide">
  <h2 id="decide">How you decide</h2>
  <p>When someone asks their assistant how you would choose, a real answer beats a guess. Answer any you like; each is placed shared or private like any memory, and a new answer replaces the old one.</p>
  <p class="meta">${answers.size === 0 ? `${DECISION_QUESTIONS.length} questions` : `${answers.size} of ${DECISION_QUESTIONS.length} answered`}</p>
  ${shortList(items, QUESTIONS_SHOWN)}
</section>`;
}
