import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import inventory from "../../data/sources/gif-markers.json";
import { decodeGifMarkers, type GifMarkerApproval } from "../../src/api/gif-markers";
import { bucketOf } from "../../src/api/handleDictionaryAPI";

type PackedEntry = {
  h: { b: string; d: { f: string; q?: string[] }[] }[];
};

// Keep #205's sample even after further approvals. Only 釃 already had a reviewed glyph.
const sites = inventory.markers.flatMap(({ marker, occurrences }) =>
  occurrences
    .filter(({ title }) => title !== "釃" || marker !== "&4364_.gif;")
    .map((location) => ({ ...location, marker })),
);
const titles = new Set(sites.map(({ title }) => title));
const filenames = [...new Set(sites.map(({ marker }) => marker))];

function* markedStrings(title: string) {
  const lang = "a";
  const dir = join(import.meta.dirname, "../../data/dictionary/pack");
  const path = join(dir, `${bucketOf(title, lang)}.txt`);
  const pack: Record<string, PackedEntry> = JSON.parse(readFileSync(path, "utf8"));
  const entry = pack[escape(title)];
  for (const [hi, { b: reading, d }] of entry.h.entries()) {
    for (const [di, { f, q = [] }] of d.entries()) {
      for (const [index, raw] of [f, ...q].entries()) {
        // Locate literal inventory tokens in the linked original, not via the decoder's grammar.
        const hits = [...raw.matchAll(/&/g)].flatMap(({ index: offset }) => {
          const marker = filenames.find((name) => raw.startsWith(name, offset));
          return marker ? [{ marker, offset }] : [];
        });
        if (!hits.length) continue;
        const field = index === 0 ? "f" : "q";
        const text = raw.replaceAll("`", "").replaceAll("~", "");
        const context = { lang, title, reading, field, text };
        yield { entry, hi, di, quote: index - 1, context, raw, hits };
      }
    }
  }
}

const samples = [...titles]
  .flatMap((title) => [...markedStrings(title)])
  .map(({ hits, ...sample }, i) => {
    const slots = hits.map(({ marker, offset }, position) => {
      // Distinct in-memory sentinels, even for the same filename. Never infer glyphs from it.
      const glyph = String.fromCodePoint(0x20000 + 4 * i + position);
      const approval: GifMarkerApproval = { ...sample.context, position, glyph };
      return { marker, offset, approval };
    });
    return { ...sample, slots };
  });

type Sample = (typeof samples)[number];

function expectedEntry(sample: Sample, selected: Sample["slots"]) {
  // Splice right to left at original offsets, so adjacent and repeated tokens stay independent.
  let linked = sample.raw;
  for (const { offset, marker, approval } of selected.toReversed()) {
    linked = linked.slice(0, offset) + approval.glyph + linked.slice(offset + marker.length);
  }
  const expected = structuredClone(sample.entry);
  const definition = expected.h[sample.hi].d[sample.di];
  if (sample.quote < 0) definition.f = linked;
  else definition.q = (definition.q ?? []).with(sample.quote, linked);
  return expected;
}

const subsets = samples.flatMap((sample) => {
  const { title, field } = sample.context;
  const tokens = sample.slots.map(({ marker }) => marker).join(" ");
  return Array.from({ length: 2 ** sample.slots.length }, (_, mask) => {
    const selected = sample.slots.filter((_slot, i) => (mask & (1 << i)) !== 0);
    const positions = selected.map(({ approval }) => approval.position).join(",");
    const name = `${title}.${field} ${tokens} replaces only [${positions}]`;
    return { name, sample, selected };
  });
});

function siteKey({ lang, title, field, marker }: (typeof sites)[number]) {
  return `${lang}/${title}/${field}/${marker}`;
}

describe("per-string GIF approval subsets (#205)", () => {
  const allApprovals = samples.flatMap(({ slots }) => slots.map(({ approval }) => approval));

  it("covers 20 real occurrences in 16 strings with 14 × 2 + 4 + 16 distinct subsets", () => {
    const actual = samples.flatMap(({ context, slots }) =>
      slots.map(({ marker }) => siteKey({ ...context, marker })),
    );
    expect(actual.sort()).toEqual(sites.map(siteKey).sort());
    expect(actual).toHaveLength(20);
    expect(samples).toHaveLength(16);
    expect(samples.filter(({ slots }) => slots.length === 1)).toHaveLength(14);
    expect(subsets).toHaveLength(48);
    expect(new Set(subsets.map(({ name }) => name)).size).toBe(48);

    const repeated = samples.find(({ context }) => context.title === "宏儒碩學");
    expect(repeated?.slots.map(({ marker }) => marker)).toEqual([
      "&f2d9e_.gif;",
      "&f04fb_.gif;",
      "&f2fe4_.gif;",
      "&f2d9e_.gif;",
    ]);
    const adjacent = samples.find(({ context }) => context.title === "半夜敲門心不驚");
    expect(adjacent?.raw).toContain("&f470c_.gif;&f1825_.gif;");
    expect(actual.filter((key) => key.endsWith("/&22471_.gif;"))).toEqual([
      "a/把飯叫饑/q/&22471_.gif;",
      "a/撥蠟法/f/&22471_.gif;",
    ]);
  });

  for (const { name, sample, selected } of subsets) {
    it(name, () => {
      const { lang, title } = sample.context;
      const scope = { lang, title };
      const entry = structuredClone(sample.entry);
      const approvals = selected.map(({ approval }) => approval);
      const expected = expectedEntry(sample, selected);

      const result = decodeGifMarkers(entry, scope, approvals);

      expect(result).toEqual(expected);
      expect(decodeGifMarkers(result, scope, approvals), "second pass").toEqual(expected);
      if (approvals.length > 1) {
        expect(decodeGifMarkers(entry, scope, approvals.toReversed()), "reverse order").toEqual(
          expected,
        );
      }
      // Includes the other use of &22471_.gif; (把飯叫饑.q versus 撥蠟法.f), even for [].
      const others = allApprovals.filter((row) => row.title !== title);
      const mixed = decodeGifMarkers(entry, scope, [...others, ...approvals]);
      expect(mixed, "other headwords").toEqual(expected);
      expect(entry).toEqual(sample.entry);
    });
  }
});
