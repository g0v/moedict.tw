/** 詞條頁顯示與「複製解釋」的回歸：以 API 實際回傳的格式渲染 DictionaryPage。 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { DictionaryPage } from "../../src/pages/DictionaryPage";

let container: HTMLDivElement;
let root: Root;
let writeText: ReturnType<typeof vi.fn<(text: string) => Promise<void>>>;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  Reflect.deleteProperty(navigator, "clipboard");
  vi.unstubAllGlobals();
});

async function renderEntry(
  word: string,
  lang: "a" | "t" | "h" | "c",
  entry: Record<string, unknown>,
): Promise<void> {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.startsWith("/api/config")) return Response.json({ assetBaseUrl: "/assets" });
      if (url.startsWith("/api/xref/")) return Response.json({});
      if (/^\/api\/(cns\/|stroke)/.test(url)) return new Response(null, { status: 404 });
      return Response.json({ title: word, ...entry });
    }),
  );
  await act(async () => {
    root.render(
      <MemoryRouter>
        <DictionaryPage word={word} lang={lang} />
      </MemoryRouter>,
    );
  });
  await vi.waitFor(() => expect(container.querySelector(".entry")).not.toBeNull());
}

async function copyEntry(): Promise<string> {
  await act(async () => {
    container.querySelector<HTMLElement>(".entry-copy-button")!.click();
  });
  return writeText.mock.calls[0][0];
}

describe("客語例句（U+FFF9 原文 U+FFFB 華語翻譯）", () => {
  const entry = {
    heteronyms: [
      {
        definitions: [
          {
            type: "動",
            def: "離開坐席。",
            example: [
              '\uFFF9<a href="./#:佢">佢</a>先退席。\uFFFB<a href="./#:他">他</a>先退席。',
              "\uFFF9便宜。\uFFFB",
              "無標記例句。",
            ],
          },
        ],
      },
    ],
  };

  it("原文與翻譯分開顯示，不露出標記字元", async () => {
    await renderEntry("退席測試", "h", entry);

    const [translated, untranslated, plain] = container.querySelectorAll(".example");
    expect(translated.querySelector(":scope > .h1")?.textContent).toBe("佢先退席。");
    expect(translated.querySelector(":scope > .mandarin")?.textContent).toBe("他先退席。");
    expect(translated.querySelector(".h1 a")?.getAttribute("href")).toBe("./#:佢");
    expect(untranslated.textContent).toBe("便宜。");
    expect(untranslated.querySelector(".mandarin")).toBeNull();
    expect(plain.textContent).toBe("無標記例句。");
    expect(container.textContent).not.toMatch(/[\uFFF9-\uFFFB]/);
  });

  it("複製解釋沿用台語例句的格式", async () => {
    await renderEntry("退席複製", "h", entry);

    const copied = await copyEntry();
    expect(copied).toContain("例：佢先退席。（他先退席。）\n例：便宜。\n無標記例句。");
    expect(copied).not.toMatch(/[\uFFF9-\uFFFB]/);
  });
});

describe("客語例句的 U+FFFB 落在原文中間", () => {
  it("句尾括號裡的整句才是華語翻譯；讀音註記不算", async () => {
    await renderEntry("標記錯位", "h", {
      heteronyms: [
        {
          definitions: [
            {
              def: "測試。",
              example: [
                '\uFFF9像係單層西裝－－無道理\uFFFB套<span class="punct">裡。</span><span class="punct">（感情</span>毫無道理可<span class="punct">言。</span>）\u200B',
                '\uFFF9哪使得\uFFFB怎麼可<span class="punct">以？</span><span class="punct">（詔、</span>此義項讀作na¹¹）\u200B',
              ],
            },
          ],
        },
      ],
    });

    const lines = Array.from(container.querySelectorAll(".example"), (example) =>
      [".h1", ".mandarin"].map((part) => example.querySelector(`:scope > ${part}`)?.textContent),
    );
    expect(lines).toEqual([
      ["像係單層西裝－－無道理套裡。", "感情毫無道理可言。"],
      ["哪使得", "怎麼可以？（詔、此義項讀作na¹¹）\u200B"],
    ]);
  });
});

describe("客語音讀層的反義詞", () => {
  it("和同義詞一樣顯示，並保留查詞連結", async () => {
    await renderEntry("老實測試", "h", {
      heteronyms: [
        {
          synonyms: '<a href="./#:篤實">篤實</a>',
          antonyms: '<a href="./#:狡猾">狡猾</a>,<a href="./#:滑頭">滑頭</a>',
          definitions: [{ type: "形", def: "誠實。" }],
        },
      ],
    });

    const antonyms = container.querySelector(".entry > .antonyms");
    expect(antonyms?.querySelector(".part-of-speech")?.textContent).toBe("反");
    expect(antonyms?.textContent).toContain("狡猾、滑頭");
    expect(antonyms?.querySelector("a")?.getAttribute("href")).toBe("./#:狡猾");
  });
});

describe("外文翻譯的量詞清單與並列簡體字", () => {
  const translations = {
    英: {
      English: [
        "bean",
        "CL:棵[ke1],粒[li4]",
        "sacrificial vessel",
        'bed (CL:<a href="./#張">張</a>|张[zhang1])\u200B',
        'variant of <a href="./#罈">罈</a>|坛[tan2]',
        "pen name of (平岡公威|平冈公威, Hiraoka Kimitake)\u200B",
        "cf 車到山前必有路,船到橋頭自然直|车到山前必有路,船到桥头自然直",
      ],
    },
    德: {
      Deutsch: [
        "Genosse (S)\u200B",
        "ZEW:個|个[ge4] (X)\u200B",
        "Mitschüler (S)\u200B, ZEW: 位[wei4], 个[ge4] (X)\u200B",
        "ZEW für Bettdecken",
        "Abk. für 德国|德國[de2 guo2] (X)\u200B",
        "Variante von 罈|坛[tan2] (X)\u200B",
        "",
      ],
    },
    法: { francais: "haricot" },
  };

  it.each([
    [
      "英",
      "bean, sacrificial vessel, bed, variant of 罈[tan2], pen name of (平岡公威, Hiraoka Kimitake)\u200B, cf 車到山前必有路,船到橋頭自然直",
    ],
    [
      "德",
      "Genosse (S)\u200B, Mitschüler (S)\u200B, ZEW für Bettdecken, Abk. für 德國[de2 guo2] (X)\u200B, Variante von 罈[tan2] (X)\u200B",
    ],
    ["法", "haricot"],
  ] as const)("%s文", async (label, expected) => {
    await renderEntry(`翻譯測試${label}`, "a", {
      heteronyms: [{ definitions: [{ def: "測試。" }] }],
      translation: translations[label],
    });
    expect(container.querySelector(".fw_def")?.textContent).toBe(expected);
  });
});

describe("複製解釋包含音讀層的似／反", () => {
  it.each(["t", "h"] as const)("lang=%s", async (lang) => {
    const word = `似反複製${lang}`;
    const link = (target: string) =>
      `<a href="./#${lang === "t" ? "'" : ":"}${target}">${target}</a>`;
    await renderEntry(word, lang, {
      heteronyms: [
        {
          synonyms: `${link("便衣")},${link("便衫")}`,
          antonyms: link("制服"),
          definitions: [{ type: "名", def: "平常穿的衣服。" }],
        },
        { definitions: [{ type: "動", def: "第二個音讀。" }] },
      ],
    });

    // 標籤與詞之間有沒有空格由版面決定，這裡不限制。
    expect((await copyEntry()).replace(/^([似反]) /gm, "$1")).toBe(
      `${word}\n\n名\n1. 平常穿的衣服。\n\n似便衣、便衫\n反制服\n\n${word}\n\n動\n1. 第二個音讀。`,
    );
  });
});
