// Bump when Emoji PNG pixels change, to bypass older browser and edge copies.
export const EMOJI_GLYPH_VERSION = "3";

export function hasRegionalFlag(text: string): boolean {
  return /\p{Regional_Indicator}{2}/u.test(text);
}

/** One half of a regional flag, such as 🇩 in 🇩🇪. */
export function isRegionalLetter(text: string): boolean {
  return /^\p{Regional_Indicator}$/u.test(text);
}

// In the pictograph blocks, pictorial Emoji such as 👁 and 🌡 can be drawn
// even without VS16. Restrict bare text-style matches to these blocks rather
// than treating every character with the Emoji property (including # and ©)
// as a glyph-card emoji.
const BARE_TEXT_PICTOGRAPH =
  /(?=\p{Emoji})(?=\p{Extended_Pictographic})[\u{1F300}-\u{1FAFF}](?!\uFE0E)/u;
// BMP picture groups from Unicode 17 emoji-test.txt, verified against Noto Emoji.
// Leave the Symbols group and ordinary card-suit notation on the text path.
const BARE_BMP_PICTOGRAPH = /[☺☹☠❣❤✌☝✍⛷⛹☘⛰⛩♨⛴✈⏱⏲☀☁⛈☂⛱❄☃☄⛸♟⛑☎⌨✉✏✒✂⛏⚒⚔⚙⚖⛓⚗⚰⚱](?!\uFE0E)/u;

export function hasEmojiGlyph(text: string): boolean {
  // Plain digits, © and other text-presentation symbols keep their usual font.
  return (
    /(?:\p{Emoji_Presentation}(?!\uFE0E)|\p{Emoji}\uFE0F|[#*0-9]\u20E3)/u.test(text) ||
    BARE_TEXT_PICTOGRAPH.test(text) ||
    BARE_BMP_PICTOGRAPH.test(text)
  );
}

export function isEmojiOnlyGlyphCard(text: string): boolean {
  if (!hasEmojiGlyph(text)) return false;
  const segments = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text);
  for (const { segment } of segments) {
    if (segment !== " " && !hasEmojiGlyph(segment)) return false;
  }
  return true;
}
