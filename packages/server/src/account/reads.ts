/**
 * How often what this member shares answered someone's question: a count only. Clonaar Memory keeps no record
 * of who asked, what, or which memories answered, so looking someone up stays private to the person
 * looking, and a question about a surprise stays a surprise.
 */
export const ANSWER_DAYS = 30;

export function readsSection(input: { answered: number }): string {
  const n = input.answered;
  const count =
    n === 0
      ? `<p class="empty">No one’s assistant has asked about you in the last ${ANSWER_DAYS} days.</p>`
      : `<p><strong>${n}</strong> ${n === 1 ? 'question' : 'questions'} answered from what you share, in the last ${ANSWER_DAYS} days.</p>`;
  return `<p>When someone’s assistant asks about you, it receives only what you share. Your private memories are never sent.</p>${count}`;
}
