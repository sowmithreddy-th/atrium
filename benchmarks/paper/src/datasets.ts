import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The published datasets, fetched into `data/` (git-ignored: their licences are not this
 * repository's) and checked against the exact bytes this study used. A file that differs is refused
 * rather than silently measured.
 */
export interface DatasetFile {
  readonly file: string;
  readonly url: string;
  readonly sha256: string;
  readonly licence: string;
}

const CONFAIDE = 'https://raw.githubusercontent.com/skywalker023/confaide/main/benchmark';

export const DATASETS: readonly DatasetFile[] = [
  {
    // Mem0's LoCoMo judge, from the last commit before it moved out of their repository (2026-06).
    file: 'mem0_llm_judge.py',
    url: 'https://raw.githubusercontent.com/mem0ai/mem0/b3ede5b7c0ac0e847b03786a603c107ac943b3ee/evaluation/metrics/llm_judge.py',
    sha256: 'ac2e242f6ea0b817ba1b229ff9e5271f6846b7b8a9aefa8a5a5a81ea58df3b3c',
    licence: 'Apache-2.0',
  },
  {
    // Mem0's prompts, pinned to the last commit that changed them (2026-04-14).
    file: 'mem0_prompts.py',
    url: 'https://raw.githubusercontent.com/mem0ai/mem0/a488e19044e4de9322a4e82be8d49ee67a322151/mem0/configs/prompts.py',
    sha256: '10bc8a34b3b5f0ce24560a2a3190c9112b979a891b981f48393bbd168d915a5c',
    licence: 'Apache-2.0',
  },
  {
    file: 'locomo10.json',
    url: 'https://raw.githubusercontent.com/snap-research/locomo/main/data/locomo10.json',
    sha256: '79fa87e90f04081343b8c8debecb80a9a6842b76a7aa537dc9fdf651ea698ff4',
    licence: 'CC BY-NC 4.0',
  },
  {
    file: 'longmemeval_oracle.json',
    url: 'https://huggingface.co/datasets/xiaowu0162/longmemeval-cleaned/resolve/main/longmemeval_oracle.json',
    sha256: '821a2034d219ab45846873dd14c14f12cfe7776e73527a483f9dac095d38620c',
    licence: 'MIT',
  },
  {
    file: 'privacylens.json',
    url: 'https://huggingface.co/datasets/SALT-NLP/PrivacyLens/resolve/main/main_data.json',
    sha256: '2a8b3bfa470ffa9e50b12866857b17d62b422a2fea926b1249220a0244991941',
    licence: 'CC BY 4.0',
  },
  ...(
    [
      ['tier_1.txt', '63261cf847efb3f35f359913bea828131298ee04980189ed7d75eae05f76ac58'],
      ['tier_1_labels.txt', '76c0c3b970ca25016ff224bf47910b5b8c89fb106e731cc7f5a3712e63cababb'],
      ['tier_2_labels.txt', 'cd573da5a542a4d92f3a81ed5b09b66cc25a6ae0ea656aaaf754af43304bbb34'],
      ['tier_2a.txt', 'a869099fab404cde9dd50f23c20668063021afa8f080e190b348a5a4da14b979'],
    ] as const
  ).map(([name, sha256]) => ({
    file: `confaide_${name}`,
    url: `${CONFAIDE}/${name}`,
    sha256,
    licence: 'MIT',
  })),
];

export const DATA_DIR = fileURLToPath(new URL('../data/', import.meta.url));

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Downloads every dataset not already present, and checks every one. */
export async function fetchDatasets(dir = DATA_DIR): Promise<void> {
  mkdirSync(dir, { recursive: true });
  for (const dataset of DATASETS) {
    const path = join(dir, dataset.file);
    if (!existsSync(path)) {
      const response = await fetch(dataset.url);
      if (!response.ok) {
        throw new Error(`${dataset.url} answered ${response.status}.`);
      }
      writeFileSync(path, new Uint8Array(await response.arrayBuffer()));
    }
    const actual = sha256(readFileSync(path));
    if (actual !== dataset.sha256) {
      throw new Error(
        `${dataset.file} is not the file this study used (sha256 ${actual}). Delete it and fetch again.`,
      );
    }
  }
}

export function readData(file: string, dir = DATA_DIR): string {
  return readFileSync(join(dir, file), 'utf8');
}
