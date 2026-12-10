import {
  ANSWER_LENGTH,
  type Memory,
  QUESTIONS,
  type Question,
  type QuestionGroup,
  splitAnswer,
  TIPS_IT,
} from '@atrium-ai/core';
import { escapeHtml } from '../html.js';
import { action, formToken, shortList } from '../web/ui.js';
import { reasonText } from './placement.js';

export const QUESTIONS_STYLE = `
  .picks { display: flex; flex-wrap: wrap; gap: 8px; border: 0; padding: 0; margin: 0; min-width: 0; }
  .picks label { display: flex; gap: 8px; align-items: center; margin: 0; padding: 10px 14px; border: 1px solid var(--line); border-radius: 999px; font-weight: 500; cursor: pointer; }
  .picks input { width: 18px; height: 18px; margin: 0; accent-color: var(--accent); }
  .answer { display: block; margin-top: 4px; }
  .placed { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin-top: 4px; }
  .placed form { display: inline; }
  .placed button { padding: 6px 12px; }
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

/** How many questions show before "Show more". */
const QUESTIONS_SHOWN = 3;

/** Each group's heading, anchor and why it is asked. */
const GROUPS: Readonly<Record<QuestionGroup, { id: string; title: string; why: string }>> = {
  likes: {
    id: 'likes',
    title: 'What you like',
    why: 'What your family and friends most often ask their assistant about you: gifts, food, places, what to recommend.',
  },
  decides: {
    id: 'decide',
    title: 'How you decide',
    why: 'When someone asks their assistant how you would choose, a real answer beats a guess.',
  },
};

/**
 * Where an answer went and why, with the button to move it, as on a memory. A shared answer can be
 * read by the people who may read the member; a private one says why the filter kept it.
 */
function placed(form: string, memory: Memory, section: string): string {
  const path = `/account/memories/${encodeURIComponent(memory.id)}/placement`;
  if (memory.placement === 'shared') {
    return `<span class="placed"><span class="meta"><strong>Shared</strong>: the people who can read you can see this answer.</span>${action(form, path, 'Make private', { fields: { placement: 'private', section } })}</span>`;
  }
  return `<span class="placed"><span class="meta"><strong>Private</strong>: ${escapeHtml(reasonText(memory))}</span>${action(form, path, 'Share', { fields: { placement: 'shared', section } })}</span>`;
}

/** The page section of one group of questions: the ones still to answer first, three shown. */
function groupSection(
  form: string,
  group: QuestionGroup,
  answers: ReturnType<typeof currentAnswers>,
): string {
  const { id, title, why } = GROUPS[group];
  const questions = QUESTIONS.filter((question) => question.group === group);
  const answered = questions.filter((question) => answers.has(question.id)).length;
  const ordered = [
    ...questions.filter((question) => !answers.has(question.id)),
    ...questions.filter((question) => answers.has(question.id)),
  ];
  const items = ordered.map((question) => {
    const current = answers.get(question.id);
    const shown = current
      ? `<span class="answer">${escapeHtml(current.reason ? `${current.answer}, because ${current.reason}` : current.answer)}</span>${placed(form, current.memory, id)}`
      : '<span class="meta">Not answered yet</span>';
    return `<li><span class="item-text">${escapeHtml(question.text)}${shown}<details class="more"><summary>${current ? 'Change your answer' : 'Answer'}</summary>${answerForm(form, question, current)}</details></span></li>`;
  });
  return `<section aria-labelledby="${id}">
  <h2 id="${id}">${title}</h2>
  <p>${why} Answer any you like; each is placed shared or private like any memory, and a new answer replaces the old one.</p>
  <p class="meta">${answered === 0 ? `${questions.length} questions` : `${answered} of ${questions.length} answered`}</p>
  ${shortList(items, QUESTIONS_SHOWN)}
</section>`;
}

/** The two question sections of the members' page: "What you like", then "How you decide". */
export function questionsSection(form: string, memories: readonly Memory[]): string {
  const answers = currentAnswers(memories);
  return `${groupSection(form, 'likes', answers)}
${groupSection(form, 'decides', answers)}`;
}
