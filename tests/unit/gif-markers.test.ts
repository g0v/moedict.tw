import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import approvals from "../../data/sources/gif-approvals.json";
import inventory from "../../data/sources/gif-markers.json";
import { handleDictionaryAPI } from "../../src/api/handleDictionaryAPI";
import {
  buildDictionaryPathname,
  stripTags,
  type DictionaryLang,
} from "../../src/utils/dictionary-route";

const dictionary = join(import.meta.dirname, "../../data/dictionary");
const markerPattern = /&[^&;\s"<>]+\.gif;/gi;

interface MarkedEntry {
  readonly lang: DictionaryLang;
  readonly title: string;
  readonly shard: string;
  readonly packed: string;
  readonly hits: readonly {
    marker: string;
    field: string;
    reading: string;
    text: string;
    position: number;
  }[];
}

// Keep the containing field through arrays (q), including repeated markers in one quote.
function findMarkers(value: unknown, field = "", reading = ""): MarkedEntry["hits"] {
  if (typeof value === "string") {
    return Array.from(value.matchAll(markerPattern), ([marker], position) => ({
      marker,
      field,
      reading,
      text: value.replace(/[`~]/g, ""),
      position,
    }));
  }
  if (Array.isArray(value)) return value.flatMap((item) => findMarkers(item, field, reading));
  if (!value || typeof value !== "object") return [];
  const pronunciation = "b" in value && typeof value.b === "string" ? value.b : reading;
  return Object.entries(value).flatMap(([key, item]) => findMarkers(item, key, pronunciation));
}

function scanPacks(): MarkedEntry[] {
  const entries: MarkedEntry[] = [];
  for (const lang of ["a", "t", "h", "c"] as const) {
    const dir = `p${lang}ck`;
    for (const file of readdirSync(join(dictionary, dir)).sort()) {
      if (!file.endsWith(".txt")) continue;
      const shard = `${dir}/${file}`;
      const text = readFileSync(join(dictionary, shard), "utf8");
      // A JSON unicode escape can hide any character of the marker.
      if (!/\.gif;|\\u/i.test(text)) continue;
      const pack: Record<string, unknown> = JSON.parse(text);
      for (const [key, entry] of Object.entries(pack)) {
        const hits = findMarkers(entry);
        if (hits.length) {
          entries.push({
            lang,
            title: unescape(key),
            shard,
            packed: JSON.stringify({ [key]: entry }),
            hits,
          });
        }
      }
    }
  }
  return entries;
}

async function responseBody(path: string, shard: string, packed: string) {
  const url = new URL(path, "https://www.moedict.tw");
  // The R2 cache is keyed by binding identity. Never share it with the masked control.
  const DICTIONARY = {
    async get(key: string) {
      return key === shard ? { text: async () => packed } : null;
    },
  };
  const response = await handleDictionaryAPI(new Request(url), url, { DICTIONARY });
  expect(response.status, path).toBe(200);
  return response.text();
}

function liQuotes(body: string) {
  const entry: {
    heteronyms: { bopomofo: string; definitions: { quote?: string[] }[] }[];
  } = JSON.parse(body);
  const reading = entry.heteronyms.find((item) => item.bopomofo === "ㄌㄧˊ");
  return reading?.definitions.flatMap((item) => item.quote ?? []).map(stripTags);
}

describe("GIF marker inventory and dictionary responses (#204)", () => {
  const entries = scanPacks();
  // Independent oracle: use the reviewed source records, never the generated runtime table.
  const approved = new Map(
    approvals.map(({ lang, title, field, reading, text, position, marker, glyph }) => [
      JSON.stringify([lang, title, field, reading, text, position, marker]),
      glyph,
    ]),
  );

  it("accounts for every occurrence in all four packs, including its field and multiplicity", () => {
    expect(inventory.version).toBe(1);
    expect(new Set(inventory.markers.map((row) => row.marker)).size).toBe(inventory.markers.length);
    for (const row of inventory.markers) {
      expect(row.occurrences.length, row.marker).toBeGreaterThan(0);
      if (row.status === "verified") {
        expect(row.source).toMatch(/^https:\/\/dict\.variants\.moe\.edu\.tw\//);
        expect(row.glyph).toMatch(/^\p{Unified_Ideograph}$/u);
      } else {
        expect(row.status).toBe("unresolved");
        expect(row.glyph).toBeUndefined();
        expect(row.source).toBeUndefined();
      }
    }
    const expected = inventory.markers.flatMap(({ marker, occurrences }) =>
      occurrences.map(({ lang, title, field }) => JSON.stringify([lang, title, field, marker])),
    );
    const actual = entries.flatMap(({ lang, title, hits }) =>
      hits.map(({ field, marker }) => JSON.stringify([lang, title, field, marker])),
    );
    expect(actual.sort()).toEqual(expected.sort());
  });

  it("keeps the verified 集韻 quotation under the ㄌㄧˊ reading of 釃", async () => {
    // Approval follows the source citation, not every future use of the same filename.
    const pin = inventory.markers.find((row) => row.marker === "&4364_.gif;");
    expect(pin?.occurrences).toEqual([{ lang: "a", title: "釃", field: "q" }]);
    const target = entries.find(({ lang, title }) => lang === "a" && title === "釃");
    if (!target) throw new Error("Missing 釃 in the GIF marker corpus");
    const raw = await responseBody("/raw/釃.json", target.shard, target.packed);
    const body = await responseBody("/api/釃.json", target.shard, target.packed);
    expect(liQuotes(raw)).toContain("《集韻．平聲．支韻》：「釃，以水&4364_.gif;糟。」");
    expect(liQuotes(body)).toContain("《集韻．平聲．支韻》：「釃，以水䍤糟。」");
  });

  for (const { lang, title, shard, packed, hits } of entries) {
    it(`${lang}/${title}: only verified display glyphs change; compatibility routes preserve markers`, async () => {
      // Keep autolinking, sanitization and legacy formatting in the control, but hide
      // the GIF syntax from the decoder. Each occurrence must survive exactly once.
      let index = 0;
      const masked = packed.replace(markerPattern, () => `MOEDICTGIF${index++}END`);
      expect(index).toBe(hits.length);
      const display = `/api${buildDictionaryPathname(lang, title)}.json`;
      const legacy = lang === "a" ? ["a", "raw", "uni", "pua"] : [lang];
      for (const path of [
        display,
        ...legacy.map((route) => `/${route}/${encodeURIComponent(title)}.json`),
      ]) {
        const control = await responseBody(path, shard, masked);
        let expected = control;
        for (const [i, { marker, field, reading, text, position }] of hits.entries()) {
          const placeholder = `MOEDICTGIF${i}END`;
          expect(control.split(placeholder), path).toHaveLength(2);
          const key = JSON.stringify([lang, title, field, reading, text, position, marker]);
          const visible = approved.get(key) ?? marker.replace("&", "&amp;");
          expected = expected.replace(placeholder, path === display ? visible : marker);
        }
        expect(await responseBody(path, shard, packed), path).toBe(expected);
      }
    });
  }
});
