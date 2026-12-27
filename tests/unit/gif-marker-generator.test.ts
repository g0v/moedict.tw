import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import semantics from "../../data/sources/gif-semantics.json";
import inventory from "../../data/sources/gif-markers.json";
import { buildGifLookup, generateGifMarkers } from "../../scripts/build-gif-markers.mjs";

const marker = "&4364_.gif;";
const approvals = semantics.markers.flatMap((item) =>
  item.occurrences.map((row) => ({
    ...row,
    marker: item.marker,
    glyph: item.text,
    source: item.source,
  })),
);
const pin = approvals.find(
  (item) =>
    item.marker === marker &&
    item.lang === "a" &&
    item.title === "釃" &&
    item.reading === "ㄌㄧˊ" &&
    item.field === "q" &&
    item.position === 0 &&
    item.text === "《集韻．平聲．支韻》：「釃，以水&4364_.gif;糟。」",
);
const snapshot = inventory.markers.find((item) => item.marker === marker);
if (!pin || !snapshot) throw new TypeError("Missing 釃 citation or inventory marker");
const { glyph, source } = pin;
const location = { lang: pin.lang, title: pin.title, field: pin.field };
// Keep the real pack multiplicity, but isolate negative cases from unrelated approvals.
const verified = {
  ...snapshot,
  source,
  occurrences: snapshot.occurrences.filter(
    (item) => item.lang === pin.lang && item.title === pin.title && item.field === pin.field,
  ),
};
const pinInventory = { version: inventory.version, markers: [verified] };
const pinApprovals = [pin];

describe("GIF approval validation", () => {
  it.each([
    ["missing marker", [], /Missing.*evidence/],
    ["malformed token", [{ ...verified, marker: "missing.gif" }], /inventory row/],
    ["unresolved", [{ marker, status: "unresolved", occurrences: [location] }], /unverified/],
    ["unresolved with proof", [{ ...verified, status: "unresolved" }], /unresolved evidence/],
    ["unknown status", [{ ...verified, status: "guessed" }], /status/],
    ["absent evidence", [{ ...verified, source: undefined }], /Invalid glyph or evidence/],
    ["wrong origin", [{ ...verified, source: "https://example.org/" }], /Invalid glyph/],
    ["multiple glyphs", [{ ...verified, glyph: "甲乙" }], /Invalid glyph or evidence/],
    ["changed glyph", [{ ...verified, glyph: "乙" }], /stale GIF evidence/],
    ["changed proof", [{ ...verified, source: `${source}&v=2` }], /stale GIF evidence/],
    ["empty locations", [{ ...verified, occurrences: [] }], /inventory row/],
    ["duplicate marker", [verified, verified], /Duplicate GIF marker/],
    ["conflicting marker", [verified, { ...verified, glyph: "乙" }], /Duplicate GIF marker/],
  ] as const)("rejects %s in the upstream snapshot", (_, markers, reason) => {
    expect(() => generateGifMarkers({ version: 1, markers }, pinApprovals)).toThrow(reason);
  });

  it.each([
    ["missing approval", [], /Missing GIF approval/],
    ["duplicate approval", [pin, pin], /Duplicate GIF approval/],
    ["conflicting approval", [pin, { ...pin, glyph: "甲" }], /stale GIF evidence/],
    ["missing reading", [{ ...pin, reading: "" }], /Invalid GIF approval/],
    ["unsupported field", [{ ...pin, field: "e" }], /Invalid GIF approval/],
    ["wrong dictionary", [{ ...pin, lang: "t" }], /Missing GIF occurrence/],
    ["wrong title", [{ ...pin, title: "甲" }], /Missing GIF occurrence/],
    ["wrong field", [{ ...pin, field: "f" }], /Missing GIF occurrence/],
    ["other reading of the same headword", [{ ...pin, reading: "ㄙ" }], /Stale/],
    ["new whitespace in the citation", [{ ...pin, text: `${pin.text} ` }], /Stale/],
    ["negative position", [{ ...pin, position: -1 }], /Invalid GIF approval/],
    ["fractional position", [{ ...pin, position: 0.5 }], /Invalid GIF approval/],
    ["out-of-range position", [{ ...pin, position: 1 }], /Invalid GIF position/],
  ] as const)("rejects %s against the real inventory and pack", (_, reviews, reason) => {
    expect(() => generateGifMarkers(pinInventory, reviews)).toThrow(reason);
  });

  it.each([
    ["missing entry", undefined, /Missing GIF entry/],
    ["invalid definitions", { t: pin.title, h: [{ b: pin.reading, d: "bad" }] }, /definitions/],
    ["non-text quote", { t: pin.title, h: [{ b: pin.reading, d: [{ q: [12] }] }] }, /Malformed/],
    ["scalar quote", { t: pin.title, h: [{ b: pin.reading, d: [{ q: pin.text }] }] }, /Malformed/],
  ] as const)("rejects a %s in the pack", (_, entry, reason) => {
    expect(() => generateGifMarkers(pinInventory, pinApprovals, () => entry)).toThrow(reason);
  });
});

describe("per-occurrence GIF approvals", () => {
  const quote = { lang: "a", title: "甲", field: "q" };
  const definition = { ...quote, field: "f" };
  const unresolved = "&other.GIF;";
  const tokens = `${unresolved}${marker}${marker}`;
  const repeated = {
    version: 1,
    markers: [
      { ...verified, occurrences: [quote, quote, quote, definition] },
      { marker: unresolved, status: "unresolved", occurrences: [quote] },
    ],
  };
  const reading = "ㄐㄧㄚˇ";
  const loadEntry = () => ({
    t: "甲",
    h: [{ b: reading, d: [{ q: [marker, `\`甲~  ${tokens}`], f: `\`乙~${marker}` }] }],
  });
  const last = { ...quote, reading, text: `甲  ${tokens}`, position: 2, glyph };
  const review = { ...last, marker, source };

  it("keeps only 釃 when another headword is added to the verified marker", () => {
    const expanded = { ...verified, occurrences: [quote, ...verified.occurrences] };
    const json = generateGifMarkers({ version: 1, markers: [expanded] }, pinApprovals);
    expect(JSON.parse(json)).toEqual([
      {
        lang: "a",
        title: "釃",
        reading: "ㄌㄧˊ",
        field: "q",
        text: pin.text,
        position: 0,
        glyph: "䍤",
      },
    ]);
  });

  it("counts unresolved tokens per string and emits only the reviewed use", () => {
    const json = generateGifMarkers(repeated, [review], loadEntry);
    expect(JSON.parse(json)).toEqual([last]);
  });

  it("refuses a position occupied by another marker in the very same quote", () => {
    expect(() => generateGifMarkers(repeated, [{ ...review, position: 0 }], loadEntry)).toThrow(
      /Invalid GIF position/,
    );
  });

  it("rejects a stale count even when the approved text still matches", () => {
    const extra = { ...verified, occurrences: [...verified.occurrences, location] };
    const stale = { version: 1, markers: [extra] };
    expect(() => generateGifMarkers(stale, pinApprovals)).toThrow(/Stale/);
  });

  it("rejects indistinguishable quotes even if inventory multiplicity agrees", () => {
    const twice = { version: 1, markers: [{ ...verified, occurrences: [location, location] }] };
    const entry = { t: pin.title, h: [{ b: pin.reading, d: [{ q: [pin.text, pin.text] }] }] };
    expect(() => generateGifMarkers(twice, pinApprovals, () => entry)).toThrow(/ambiguous/);
  });

  it("emits identical bytes regardless of review order, including scalar definitions", () => {
    const def = { ...definition, reading, text: `乙${marker}`, position: 0, glyph };
    const first = { ...last, position: 1 };
    const reviews = [review, { ...def, marker, source }, { ...first, marker, source }];
    const forward = generateGifMarkers(repeated, reviews, loadEntry);
    expect(JSON.parse(forward)).toEqual([def, first, last]);
    expect(generateGifMarkers(repeated, reviews.toReversed(), loadEntry)).toBe(forward);
  });
});

it("ships a byte-fresh lookup and one original image per marker for Capacitor", () => {
  const file = join(import.meta.dirname, "../../src/generated/gif-markers.json");
  const generated = buildGifLookup();
  expect(readFileSync(file, "utf8")).toBe(generated);
  const expected = approvals.map(({ marker: _marker, source: _source, ...row }) => row);
  const { rows, images } = JSON.parse(generated);
  expect(rows).toHaveLength(expected.length);
  expect(rows).toEqual(expect.arrayContaining(expected));
  expect(images).toEqual(
    semantics.markers.map(({ occurrences: _occurrences, sha256: _sha256, ...image }) => image),
  );
});

it.each([
  { image: "data:image/gif;base64,AAAA" },
  { source: "https://example.org/char/4364_.gif" },
  { variantIds: ['"><script>'] },
  { sha256: "0".repeat(64) },
  { text: "甲乙" },
  { occurrences: [] },
])("refuses invalid original or metadata %j", (patch) => {
  const [first, ...others] = semantics.markers;
  expect(() =>
    buildGifLookup({ version: 1, markers: [{ ...first, ...patch }, ...others] }),
  ).toThrow();
});
