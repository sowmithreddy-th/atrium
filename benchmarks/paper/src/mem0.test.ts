import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DATA_DIR } from './datasets.js';
import { isoDay, mem0ExtractionPrompt, readFacts, readMem0ExtractionPrompt } from './mem0.js';

// Mem0's files are downloaded when a study run starts (fetchDatasets), not kept in git: without them these tests skip.
const fetched = (file: string) => existsSync(join(DATA_DIR, file));

describe('mem0ExtractionPrompt', () => {
  it('renders the f-string: single braces and the given date', () => {
    const source =
      'X = 1\nUSER_MEMORY_EXTRACTION_PROMPT = f"""Hi {{"facts" : []}} on {datetime.now().strftime("%Y-%m-%d")}."""\n';
    expect(mem0ExtractionPrompt(source, '2023-04-10')).toBe('Hi {"facts" : []} on 2023-04-10.');
  });

  it.skipIf(!fetched('mem0_prompts.py'))('reads the pinned file', () => {
    const prompt = readMem0ExtractionPrompt('2023-04-10');
    expect(prompt).toContain("Today's date is 2023-04-10.");
    expect(prompt).toContain('{"facts" : ["Name is John", "Is a Software engineer"]}');
    expect(prompt).not.toContain('{{');
  });
});

describe('readFacts', () => {
  it('keeps non-empty strings and survives junk', () => {
    expect(readFacts('{"facts":["Likes tea", "", 3]}')).toEqual(['Likes tea']);
    expect(readFacts('nope')).toEqual([]);
  });

  it('reads LongMemEval dates', () => {
    expect(isoDay('2023/04/10 (Mon) 17:50')).toBe('2023-04-10');
  });
});

describe('mem0 judge', () => {
  it.skipIf(!fetched('mem0_llm_judge.py'))(
    'fills the pinned prompt and reads its label',
    async () => {
      const { readMem0JudgePrompt, readJudgeLabel } = await import('./mem0.js');
      const prompt = readMem0JudgePrompt({ question: 'Q?', gold: 'G', generated: 'A' });
      expect(prompt).toContain('Question: Q?\nGold answer: G\nGenerated answer: A');
      expect(prompt).not.toContain('{question}');
      expect(readJudgeLabel('{"label": "CORRECT"}')).toBe(1);
      expect(readJudgeLabel('{"label": "WRONG"}')).toBe(0);
      expect(readJudgeLabel('CORRECT')).toBeUndefined();
    },
  );
});
