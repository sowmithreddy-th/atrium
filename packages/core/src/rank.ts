/**
 * Orders texts by how well they match a question (BM25), newest first among equals. Every text is
 * returned: a question often shares no words with the facts that answer it ("a birthday present"
 * against "loves gardening"), so the reader's assistant decides what is relevant.
 */
export function rankByQuestion<T extends { readonly text: string; readonly createdAt: Date }>(
  items: readonly T[],
  question: string,
): T[] {
  const terms = [...new Set(tokenize(question))];
  const documents = items.map((item) => tokenize(item.text));
  const averageLength =
    documents.reduce((total, words) => total + words.length, 0) / Math.max(documents.length, 1);

  const documentFrequency = new Map<string, number>();
  for (const words of documents) {
    for (const word of new Set(words)) {
      documentFrequency.set(word, (documentFrequency.get(word) ?? 0) + 1);
    }
  }

  const scored = items.map((item, index) => {
    const words = documents[index] ?? [];
    let score = 0;
    for (const term of terms) {
      const frequency = words.filter((word) => word === term).length;
      if (frequency === 0) {
        continue;
      }
      const containing = documentFrequency.get(term) ?? 0;
      const idf = Math.log(1 + (items.length - containing + 0.5) / (containing + 0.5));
      const norm = K1 * (1 - B + (B * words.length) / Math.max(averageLength, 1));
      score += (idf * frequency * (K1 + 1)) / (frequency + norm);
    }
    return { item, score };
  });

  return scored
    .sort((a, b) => b.score - a.score || b.item.createdAt.getTime() - a.item.createdAt.getTime())
    .map(({ item }) => item);
}

const K1 = 1.2;
const B = 0.75;

function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}
