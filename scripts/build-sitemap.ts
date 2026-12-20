import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { dictionaryCanonicalUrl, escapeHeadContent, SITE_ORIGIN } from "../src/ssr/head";
import {
  buildDictionaryPathname,
  classifyRoute,
  type DictionaryLang,
} from "../src/utils/dictionary-route";

const PACKS = [
  ["a", "pack"],
  ["t", "ptck"],
  ["h", "phck"],
  ["c", "pcck"],
] as const;
const MAX_URLS = 50_000;
const MAX_BYTES = 52_428_800;
const DICTIONARY_DIR = join(import.meta.dirname, "../data/dictionary");
const CLIENT_DIR = join(import.meta.dirname, "../dist/client");

const xmlHeader = '<?xml version="1.0" encoding="UTF-8"?>\n';
const ns = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
const urlHeader = `${xmlHeader}<urlset ${ns}>\n`;
const urlFooter = "</urlset>\n";

async function readEntryUrls(lang: DictionaryLang, pack: string): Promise<string[]> {
  const dir = join(DICTIONARY_DIR, pack);
  const urls = new Set<string>();
  for (const filename of await readdir(dir)) {
    // Special shards are lists, not single-headword routes.
    if (!/^\d+\.txt$/.test(filename)) continue;
    const entries: unknown = JSON.parse(await readFile(join(dir, filename), "utf8"));
    if (!entries || typeof entries !== "object" || Array.isArray(entries)) {
      throw new Error(`Expected a dictionary pack: ${pack}/${filename}`);
    }
    for (const [key, value] of Object.entries(entries)) {
      if (!value) continue;
      // Pack keys use escape(), not percent-encoded UTF-8.
      const word = unescape(key);
      const pathname = buildDictionaryPathname(lang, word);
      const route = classifyRoute(pathname);
      if (
        !word ||
        word.trim() !== word ||
        /\.[a-z0-9]+$/i.test(pathname) ||
        route.kind !== "entry" ||
        route.idx !== undefined ||
        route.lang !== lang ||
        route.text !== word
      )
        continue;
      urls.add(dictionaryCanonicalUrl(lang, word));
    }
  }
  if (!urls.size) throw new Error(`No indexable entries found in ${pack}`);
  return [...urls].sort();
}

async function buildSitemap(): Promise<void> {
  await mkdir(CLIENT_DIR, { recursive: true });
  const index: string[] = [];
  const wrapperBytes = Buffer.byteLength(urlHeader + urlFooter);
  for (const [lang, pack] of PACKS) {
    const urls = await readEntryUrls(lang, pack);
    let part = 0;
    let rows: string[] = [];
    let bytes = wrapperBytes;
    const writePart = async () => {
      const name = `sitemap-${lang}-${String(++part).padStart(2, "0")}.xml`;
      await writeFile(join(CLIENT_DIR, name), `${urlHeader}${rows.join("")}${urlFooter}`);
      index.push(`  <sitemap><loc>${SITE_ORIGIN}/${name}</loc></sitemap>\n`);
      rows = [];
      bytes = wrapperBytes;
    };
    for (const url of urls) {
      if (url.length >= 2048) throw new Error(`Sitemap URL exceeds the protocol limit: ${url}`);
      const row = `  <url><loc>${escapeHeadContent(url)}</loc></url>\n`;
      const rowBytes = Buffer.byteLength(row);
      if (rows.length === MAX_URLS || bytes + rowBytes > MAX_BYTES) await writePart();
      rows.push(row);
      bytes += rowBytes;
    }
    if (rows.length) await writePart();
    console.log(`sitemap: ${lang}: ${urls.length} URLs in ${part} files`);
  }
  await writeFile(
    join(CLIENT_DIR, "sitemap.xml"),
    `${xmlHeader}<sitemapindex ${ns}>\n${index.join("")}</sitemapindex>\n`,
  );
}

await buildSitemap();
