import type { DictionaryAPIResponse } from "../api/handleDictionaryAPI";
import { buildDictionaryPathname, type DictionaryLang } from "../utils/dictionary-route";
import { sanitizeDictionaryHtml } from "../utils/sanitize-dictionary-html";
import { gifFieldHtml } from "../utils/gif-markup";
import { escapeHeadContent } from "./head";

const SOURCES = {
  a: "教育部《重編國語辭典修訂本》，CC BY-ND 3.0 臺灣",
  t: "教育部《臺灣台語常用詞辭典》，CC BY-ND 3.0 臺灣",
  h: "教育部《臺灣客語辭典》，CC BY-ND 3.0 臺灣",
  c: "中華文化總會《兩岸詞典》，CC BY-NC-ND 3.0 臺灣",
} as const;

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is Record<string, unknown> =>
          item !== null && typeof item === "object" && !Array.isArray(item),
      )
    : [];
}

function corpusHtml(value: unknown): string {
  return typeof value === "string" ? sanitizeDictionaryHtml(value, "crawlable") : "";
}

function renderItems(
  value: unknown,
  tag: "div" | "blockquote",
  prefix = "",
  gifs?: unknown,
): string {
  return (Array.isArray(value) ? value : [value])
    .map((item, index) =>
      gifs && typeof item === "string" ? gifFieldHtml(item, gifs, index, true) : corpusHtml(item),
    )
    .filter(Boolean)
    .map(
      (content) =>
        `<${tag}>${prefix}${content
          .replaceAll("\uFFF9", "")
          .replace(/[\uFFFA\uFFFB](?!$)/g, "<br>")
          .replace(/[\uFFFA\uFFFB]$/g, "")}</${tag}>`,
    )
    .join("");
}

function renderDefinition(definition: Record<string, unknown>): string {
  const { type, def, example, quote, link, synonyms, antonyms } = definition;
  const partOfSpeech = corpusHtml(type);
  const label = partOfSpeech ? `<b>${partOfSpeech}</b> ` : "";
  const body =
    definition.gifMarkers && typeof def === "string"
      ? gifFieldHtml(def, definition.gifMarkers, undefined, true)
      : corpusHtml(def);
  return `<li>${label}${body}${renderItems(example, "blockquote")}${renderItems(quote, "blockquote", "", definition.gifMarkers)}${renderItems(link, "div")}${renderItems(synonyms, "div", "似：")}${renderItems(antonyms, "div", "反：")}</li>`;
}

function renderHeteronym(heteronym: Record<string, unknown>): string {
  const { bopomofo, pinyin, trs, alt, reading, definitions, synonyms, antonyms } = heteronym;
  const pronunciation = [bopomofo, pinyin, trs, alt, reading]
    .map(corpusHtml)
    .filter(Boolean)
    .join("　");
  const body = records(definitions).map(renderDefinition).join("");
  return `<section>${pronunciation ? `<p>${pronunciation}</p>` : ""}${body ? `<ol>${body}</ol>` : ""}${renderItems(synonyms, "div", "似：")}${renderItems(antonyms, "div", "反：")}</section>`;
}

export function renderEntry(
  entry: DictionaryAPIResponse,
  route: { readonly lang: DictionaryLang; readonly text: string },
  resolvedText: string,
): string {
  const { lang, text } = route;
  const title = corpusHtml(entry.title) || escapeHeadContent(text);
  const readings = records(entry.heteronyms).map(renderHeteronym).join("");
  const related = (entry.xrefs ?? [])
    .flatMap((xref) =>
      xref.words.flatMap((rawWord) => {
        const word = rawWord.trim().replace(/[`~]/g, "");
        return word
          ? [
              `<a href="${escapeHeadContent(buildDictionaryPathname(xref.lang, word))}">${escapeHeadContent(word)}</a>`,
            ]
          : [];
      }),
    )
    .join("、");
  const links = related ? `<p>跨語言對照：${related}</p>` : "";
  // Escaping "<" prevents an embedded </script> from ending the inert JSON element.
  const data = JSON.stringify({ lang, text, resolvedText, entry }).replaceAll("<", "\\u003c");
  return `<main class="entry-ssr" data-entry-ssr><h1>${title}</h1>${readings}${links}<footer>資料來源：${SOURCES[lang]}。<a href="/about">資料來源與授權說明</a></footer></main><script type="application/json" id="dictionary-bootstrap">${data}</script>`;
}
