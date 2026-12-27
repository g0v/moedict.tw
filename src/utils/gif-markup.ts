import type { GifOccurrence } from "../api/gif-markers";
import lookup from "../generated/gif-markers.json";
import { sanitizeDictionaryHtml } from "./sanitize-dictionary-html";

// Only the build-verified local table can supply a URL, image, ID or label.
// Never extend the corpus HTML allowlist to accept images or external links.
export const originalGifs = new Map(lookup.images.map((item) => [item.marker, item]));

export function gifFieldHtml(
  html: string,
  annotations: unknown,
  quoteIndex?: number,
  crawlable = false,
): string {
  const safe = sanitizeDictionaryHtml(html, crawlable ? "crawlable" : false);
  if (!Array.isArray(annotations)) return safe;
  const matches = annotations.filter(
    (item: GifOccurrence) =>
      item?.field === (quoteIndex === undefined ? "f" : "q") && item.quoteIndex === quoteIndex,
  );
  // Offsets count UTF-16 units in the semantic text, not in link markup.
  let offset = 0;
  return safe.replace(/<[^>]*>|&(?:amp|quot|lt|gt);|./gsu, (part) => {
    if (part.startsWith("<")) return part;
    const hit = matches.find((item) => item.offset === offset);
    offset += part.startsWith("&") ? 1 : part.length;
    const gif = originalGifs.get(hit?.marker);
    if (!gif || part !== gif.text) return part;
    const title = ["教育部原字圖", ...gif.variantIds].join(" · ");
    return `<a class="moe-gif" href="${gif.source}" aria-label="${gif.text}" title="${title}" target="_blank" rel="noopener noreferrer"><img alt="" aria-hidden="true" src="${gif.image}" width="20" height="20"><span>${gif.text}</span></a>`;
  });
}
