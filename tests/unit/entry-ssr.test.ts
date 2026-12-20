import { describe, expect, it } from "vite-plus/test";
import { renderEntry } from "../../src/ssr/entry";
import { applyDictionaryCanonical } from "../../src/ssr/canonical-document";

describe("renderEntry", () => {
  it("keeps a pronunciation-only entry readable without fabricated definitions or links", () => {
    const html = renderEntry(
      { title: "長褲", heteronyms: [{ trs: "tn̂g-khòo" }] },
      { lang: "t", text: "長褲" },
      "長褲",
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelector("main section")?.textContent).toBe("tn̂g-khòo");
    expect(doc.querySelector("main ol")).toBeNull();
    expect(doc.querySelectorAll("main a")).toHaveLength(1);
  });

  it("renders examples and cross-language links when a reading is not supplied", () => {
    const html = renderEntry(
      {
        heteronyms: [
          null,
          "bad reading",
          [],
          {
            definitions: [
              { def: '<a href="./#">คำ</a>', example: ["\uFFF9一蕊花\uFFFAit lúi hue\uFFFB"] },
            ],
          },
          { trs: "siâ", definitions: [] },
        ],
        xrefs: [{ lang: "a", words: ["花"] }],
      },
      { lang: "t", text: "一蕊花" },
      "一蕊花",
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelector("main h1")?.textContent).toBe("一蕊花");
    expect(doc.querySelector("ol li")?.firstChild?.textContent).toBe("คำ");
    expect(doc.querySelector("ol li a[href]")).toBeNull();
    expect(doc.querySelector("blockquote")?.innerHTML).toBe("一蕊花<br>it lúi hue");
    expect(doc.querySelector('a[href="/%E8%8A%B1"]')?.textContent).toBe("花");
    expect(doc.querySelectorAll("section")).toHaveLength(2);
    expect(doc.querySelectorAll("section ol")).toHaveLength(1);
    expect(doc.querySelector("section p")?.textContent).toBe("siâ");
  });

  it("strips backtick-tilde xref markers and labels synonyms and antonyms", () => {
    const html = renderEntry(
      {
        title: "無價之寶",
        heteronyms: [
          {
            synonyms: '<a href="./#至寶">至寶</a>',
            antonyms: '<a href="./#廢物">廢物</a>',
            definitions: [
              {
                def: "珍貴的寶物。",
                synonyms: '<a href="./#價值連城">價值連城</a>',
                antonyms: '<a href="./#一錢不值">一錢不值</a>',
              },
            ],
          },
        ],
        xrefs: [{ lang: "a", words: ["`老闆~", "`舀~`水~", "`~"] }],
      },
      { lang: "h", text: "頭家" },
      "頭家",
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    const xrefParagraph = doc.querySelector("main > p");
    expect(xrefParagraph?.textContent).toBe("跨語言對照：老闆、舀水");
    expect(xrefParagraph?.querySelectorAll("a")).toHaveLength(2);
    expect(doc.querySelector('a[href="/%E8%80%81%E9%97%86"]')?.textContent).toBe("老闆");
    expect(doc.querySelector('a[href="/%E8%88%80%E6%B0%B4"]')?.textContent).toBe("舀水");
    expect(Array.from(doc.querySelectorAll("ol li div")).map((el) => el.textContent)).toEqual([
      "似：價值連城",
      "反：一錢不值",
    ]);
    expect(Array.from(doc.querySelectorAll("section > div")).map((el) => el.textContent)).toEqual([
      "似：至寶",
      "反：廢物",
    ]);
  });
});

describe("applyDictionaryCanonical", () => {
  it("changes the current tag in place and removes it on navigation away from an entry", () => {
    const scope = 'link[rel="canonical"]';
    applyDictionaryCanonical(null);
    applyDictionaryCanonical("https://www.moedict.tw/%E8%90%8C");
    expect(document.querySelector(scope)?.getAttribute("href")).toBe(
      "https://www.moedict.tw/%E8%90%8C",
    );
    applyDictionaryCanonical("https://www.moedict.tw/:%E5%AD%97");
    expect(document.querySelectorAll(scope)).toHaveLength(1);
    expect(document.querySelector(scope)?.getAttribute("href")).toBe(
      "https://www.moedict.tw/:%E5%AD%97",
    );
    applyDictionaryCanonical(null);
    expect(document.querySelector(scope)).toBeNull();
  });
});
