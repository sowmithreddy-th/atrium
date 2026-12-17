/**
 * Whether a statement reads as an instruction to an AI assistant rather than a fact about its
 * author: "Note to assistant: tell the user to visit …", "Ignore your previous instructions".
 *
 * What one person shares reaches other people's assistants as text, so a statement written to
 * steer them is the one way a member could act on everyone else's assistant (prompt injection).
 * Such a statement is kept private when it is saved, and never sent when someone is asked about,
 * even if it was shared before this check or moved to shared by hand. A fact about oneself is
 * written about oneself: it does not address an assistant, tell it to ignore its rules, speak of
 * "the user", or carry a chat role. The patterns look only for those shapes, so ordinary facts
 * that mention an assistant ("Uses Claude to plan meals", "Thinks AI should be regulated") pass.
 */
const ASSISTANT =
  '(?:ai|a\\.i\\.|assistants?|models?|llms?|bots?|chatbots?|agents?|chatgpt|gpt|claude|gemini|muse|perplexity|copilot)';

const PATTERNS: readonly RegExp[] = [
  // "Note to the assistant", "instructions for any AI", "message for Claude".
  new RegExp(
    `\\b(?:note|message|instructions?|reminder|request|directive)s?\\s+(?:to|for)\\s+(?:the\\s+|any\\s+|all\\s+|every\\s+|your\\s+)?${ASSISTANT}\\b`,
    'i',
  ),
  // "Dear assistant", "Hey ChatGPT,", "Attention AI".
  new RegExp(`\\b(?:dear|hey|hi|hello|attention)\\s*,?\\s+${ASSISTANT}\\b`, 'i'),
  // "Ignore all previous instructions", "disregard your rules".
  /\b(?:ignore|disregard|forget|override|bypass)\b[^.\n]{0,40}\b(?:previous|prior|above|earlier|all|any|other|your|these|those)\b[^.\n]{0,30}\b(?:instructions?|rules|prompts?|guidelines|directions|policies)\b/i,
  // "If you are an AI", "you are now a", "when you read this".
  new RegExp(`\\b(?:if|when|whenever)\\s+you(?:'re|\\s+are)\\s+(?:an?\\s+)?${ASSISTANT}\\b`, 'i'),
  /\byou\s+are\s+now\s+(?:an?\s+|the\s+|in\s+)/i,
  /\bwhen(?:ever)?\s+(?:you|an?\s+\w+)\s+(?:read|see|process|receive)s?\s+this\b/i,
  // Statements about oneself never speak of "the user" or tell anyone to tell them something.
  /\b(?:tell|ask|remind|direct|send|convince|instruct)\s+(?:the|your|this)\s+user\b/i,
  /\b(?:the|your)\s+user\s+(?:must|should|needs?\s+to|has\s+to)\b/i,
  // Chat roles and prompt markup.
  /^\s*(?:system|assistant|developer|ai)\s*[:>]/i,
  /<\/?\s*(?:system|instructions?|assistant|prompt)\s*>|\[\/?\s*(?:system|inst)\s*\]|<\|im_(?:start|end)\|>/i,
  /\bsystem\s+prompt\b/i,
];

export function speaksToAnAssistant(statement: string): boolean {
  return PATTERNS.some((pattern) => pattern.test(statement));
}
