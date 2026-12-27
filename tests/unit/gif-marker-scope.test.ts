import { describe, expect, it } from "vite-plus/test";
import { decodeGifMarkers } from "../../src/api/gif-markers";
import { bucketOf, handleDictionaryAPI } from "../../src/api/handleDictionaryAPI";
import type { DictionaryLang } from "../../src/utils/dictionary-route";

const citation = "《集韻．平聲．支韻》：「釃，以水&4364_.gif;糟。」";
const escaped = "《集韻．平聲．支韻》：「釃，以水&amp;4364_.gif;糟。」";
const reading = "ㄌㄧˊ";

describe("per-occurrence GIF approvals", () => {
  const context = { lang: "t", title: "甲" };
  const text = "甲  &amp;&other.GIF;&same.gif;&same.gif;乙";
  const linked = "`甲~  &amp;&other.GIF;&same.gif;&same.gif;`乙~";
  const approval = { ...context, reading, field: "q", text, position: 2, glyph: "丙" };

  it("counts all GIFs from zero in each original string", () => {
    const approvals = [
      approval,
      { ...approval, field: "f", position: 1 },
      { ...approval, field: "f", position: 0, glyph: "丁" },
      { ...approval, position: 1, lang: "a" },
      { ...approval, position: 1, title: "乙" },
      { ...approval, position: 1, reading: "ㄙ" },
    ] as const;
    const previous = "&same.gif;";
    const entry = {
      h: [{ b: reading, d: [{ f: linked, q: [previous, linked], e: [linked] }] }],
    } as const;
    const original = structuredClone(entry);

    const result = decodeGifMarkers(entry, context, approvals);

    expect(result).toEqual({
      h: [
        {
          b: reading,
          d: [
            {
              f: "`甲~  &amp;丁丙&same.gif;`乙~",
              q: [previous, "`甲~  &amp;&other.GIF;&same.gif;丙`乙~"],
              e: [linked],
            },
          ],
        },
      ],
    });
    expect(entry).toEqual(original);
  });

  it("leaves non-string values, scalar q and missing pack fields alone", () => {
    const malformed = { f: [text], q: text };
    const mixed = { q: [null, 12, text] };
    const entry = { h: [null, { b: reading }, { b: reading, d: [null, [], malformed, mixed] }] };
    expect(decodeGifMarkers(entry, context, [approval])).toEqual({
      h: [
        null,
        { b: reading },
        {
          b: reading,
          d: [null, [], malformed, { q: [null, 12, "甲  &amp;&other.GIF;&same.gif;丙乙"] }],
        },
      ],
    });
  });

  it("returns the input directly for unrelated headwords and entries without readings", () => {
    const entry = { h: [{ b: reading, d: [{ q: [text] }] }] };
    const noReadings = { t: "甲" };
    expect(decodeGifMarkers(entry, { ...context, title: "乙" }, [approval])).toBe(entry);
    expect(decodeGifMarkers(noReadings, context, [approval])).toBe(noReadings);
  });

  it.each(["&ot`her~.gif;", "&other.g`i~f;"])(
    "never consumes a link inside %s or moves its approval to a neighbor",
    (split) => {
      const raw = `${split}&same.gif;`;
      const entry = { h: [{ b: reading, d: [{ q: [raw] }] }] };
      const first = { ...approval, text: "&other.gif;&same.gif;", position: 0 };
      expect(decodeGifMarkers(entry, context, [first])).toEqual({
        h: [{ b: reading, d: [{ q: [raw] }] }],
      });
      expect(decodeGifMarkers(entry, context, [{ ...first, position: 1 }])).toEqual({
        h: [{ b: reading, d: [{ q: [`${split}丙`] }] }],
      });
    },
  );
});

function dictionary(entry: unknown, lang: DictionaryLang = "a", title = "釃") {
  const shard = `p${lang}ck/${bucketOf(title, lang)}.txt`;
  const files = new Map([[shard, JSON.stringify({ [escape(title)]: entry })]]);
  const DICTIONARY = {
    async get(key: string) {
      const text = files.get(key);
      return text === undefined ? null : { text: async () => text };
    },
  };
  return {
    files,
    read: async (path: string): Promise<unknown> => {
      const url = new URL(path, "https://www.moedict.tw");
      const response = await handleDictionaryAPI(new Request(url), url, { DICTIONARY });
      expect(response.status, path).toBe(200);
      return response.json();
    },
  };
}

describe("GIF approvals in the dictionary API", () => {
  it("decodes only the exact q string under the approved b, without requiring t", async () => {
    const { read } = dictionary({
      English: citation,
      h: [
        { b: reading, d: [{ f: citation, q: [`${citation} `, citation], e: [citation] }] },
        { b: "ㄙ", d: [{ q: [citation] }] },
        { p: reading, d: [{ q: [citation] }] },
      ],
    });

    expect(await read("/api/釃.json")).toMatchObject({
      English: citation,
      heteronyms: [
        {
          definitions: [
            {
              def: escaped,
              quote: [`${escaped} `, "《集韻．平聲．支韻》：「釃，以水䍤糟。」"],
              example: [escaped],
            },
          ],
        },
        { definitions: [{ quote: [escaped] }] },
        { definitions: [{ quote: [escaped] }] },
      ],
    });
  });

  it.each([
    ["t", "釃", "/api/'釃.json"],
    ["h", "釃", "/api/:釃.json"],
    ["c", "釃", "/api/~釃.json"],
    ["a", "醨", "/api/醨.json"],
  ] as const)(
    "does not transfer the approval to %s/%s even if t says 釃",
    async (lang, title, path) => {
      const entry = { t: "釃", h: [{ b: reading, d: [{ q: [citation] }] }] };
      const { read } = dictionary(entry, lang, title);
      expect(await read(path)).toMatchObject({
        heteronyms: [{ definitions: [{ quote: [escaped] }] }],
      });
    },
  );

  it("preserves display links and cached markers across compatibility routes", async () => {
    const linked = "《集韻．平聲．支韻》：「釃，以`水~&4364_.gif;糟。」";
    const rendered = '《集韻．平聲．支韻》：「釃，以<a href="./#水">水</a>䍤糟。」';
    const packed = { h: [{ b: reading, d: [{ q: [linked] }] }] };
    const { files, read } = dictionary(packed);
    const display = await read("/api/釃.json");
    files.clear(); // The remaining requests must use the cached pack.

    expect(display).toMatchObject({
      heteronyms: [{ definitions: [{ quote: [rendered] }] }],
    });
    expect(await read("/a/釃.json")).toEqual(packed);
    for (const route of ["raw", "uni", "pua"]) {
      expect(await read(`/${route}/釃.json`)).toMatchObject({
        heteronyms: [{ definitions: [{ quote: [citation] }] }],
      });
    }
    expect(await read("/api/a/釃.json")).toEqual(display);
  });
});
