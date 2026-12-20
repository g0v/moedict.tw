// Bump when Emoji PNG pixels change, to bypass older browser and edge copies.
export const EMOJI_GLYPH_VERSION = "1";

export function hasEmojiGlyph(text: string): boolean {
  // Plain digits, © and other text-presentation symbols keep their usual font.
  return /(?:\p{Emoji_Presentation}(?!\uFE0E)|\p{Emoji}\uFE0F|[#*0-9]\u20E3)/u.test(text);
}
