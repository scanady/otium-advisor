import { GLOSSARY } from "../glossary";

/*
 * The words the screens never use (src/glossary.ts), checked in what an assistant writes, which no build check can
 * see. A proposal that uses one is turned back with the word to change, so what the household reads stays in their words.
 */

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Entries with a note in brackets say where the word is allowed ("paths", "market histories (except …)"): left to the screens.
const BANNED = Object.values(GLOSSARY as Record<string, { say: string; never: readonly string[] }>)
  .flatMap((t) => t.never.filter((n) => !n.includes("(")).map((n) => ({ word: n, say: t.say, re: new RegExp(`(^|[^\\p{L}\\p{N}])${escape(n)}($|[^\\p{L}\\p{N}])`, "iu") })));

/** The words in `text` the household's glossary rules out, each with what to say instead. */
export function wordsToFix(text: string): { word: string; say: string }[] {
  const found = BANNED.filter((b) => b.re.test(text)).map(({ word, say }) => ({ word, say }));
  return found.filter((f, i) => found.findIndex((g) => g.word.toLowerCase() === f.word.toLowerCase()) === i);
}
