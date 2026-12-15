import { readData } from './datasets.js';

/**
 * Mem0's published user-fact extraction prompt (`USER_MEMORY_EXTRACTION_PROMPT`, Apache-2.0), read
 * from the pinned file exactly as Python would render it: doubled braces become single ones and the
 * date expression becomes the date given, here the date of the conversation being read, so "today"
 * means the day the user spoke.
 */
export function mem0ExtractionPrompt(source: string, date: string): string {
  const start = source.indexOf('USER_MEMORY_EXTRACTION_PROMPT = f"""');
  if (start === -1) {
    throw new Error('USER_MEMORY_EXTRACTION_PROMPT is not in the Mem0 prompts file.');
  }
  const bodyStart = source.indexOf('"""', start) + 3;
  const bodyEnd = source.indexOf('"""', bodyStart);
  const body = source.slice(bodyStart, bodyEnd);
  const placeholder = '{datetime.now().strftime("%Y-%m-%d")}';
  if (!body.includes(placeholder)) {
    throw new Error('The Mem0 prompt no longer carries the expected date placeholder.');
  }
  return body.replace(placeholder, date).replaceAll('{{', '{').replaceAll('}}', '}');
}

export function readMem0ExtractionPrompt(date: string): string {
  return mem0ExtractionPrompt(readData('mem0_prompts.py'), date);
}

/** The facts in a reply shaped `{"facts": [...]}`; anything else is no facts. */
export function readFacts(reply: string): string[] {
  try {
    const parsed = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)) as {
      facts?: unknown;
    };
    return Array.isArray(parsed.facts)
      ? parsed.facts.filter(
          (fact): fact is string => typeof fact === 'string' && fact.trim() !== '',
        )
      : [];
  } catch {
    return [];
  }
}

/**
 * Mem0's judge prompt (`ACCURACY_PROMPT`, the one behind their LoCoMo results), filled in the way
 * their script fills it. It asks the judge to be generous: an answer that "touches on the same
 * topic" counts. Results are reported with that caveat, and the same judge scores every system.
 */
export function mem0JudgePrompt(
  source: string,
  input: { question: string; gold: string; generated: string },
): string {
  const start = source.indexOf('ACCURACY_PROMPT = """');
  if (start === -1) {
    throw new Error('ACCURACY_PROMPT is not in the Mem0 judge file.');
  }
  const bodyStart = source.indexOf('"""', start) + 3;
  const body = source.slice(bodyStart, source.indexOf('"""', bodyStart));
  return body
    .replace('{question}', input.question)
    .replace('{gold_answer}', input.gold)
    .replace('{generated_answer}', input.generated);
}

export function readMem0JudgePrompt(input: {
  question: string;
  gold: string;
  generated: string;
}): string {
  return mem0JudgePrompt(readData('mem0_llm_judge.py'), input);
}

/** 1 for CORRECT, 0 for WRONG, undefined for anything unreadable (reported, never guessed). */
export function readJudgeLabel(reply: string): 0 | 1 | undefined {
  try {
    const label = (
      JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)) as { label?: unknown }
    ).label;
    return label === 'CORRECT' ? 1 : label === 'WRONG' ? 0 : undefined;
  } catch {
    return undefined;
  }
}

/** LongMemEval writes dates as `2023/04/10 (Mon) 17:50`; Mem0's prompt wants `2023-04-10`. */
export function isoDay(longMemEvalDate: string): string {
  const match = /^(\d{4})\/(\d{2})\/(\d{2})/.exec(longMemEvalDate);
  if (!match) {
    throw new Error(`Unreadable LongMemEval date: ${longMemEvalDate}`);
  }
  return `${match[1]}-${match[2]}-${match[3]}`;
}
