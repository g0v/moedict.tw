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

describe("外文翻譯的 CC-CEDICT 標記", () => {
  it("去掉量詞清單與並列的簡體字，保留其後的釋義", async () => {
    await renderEntry("翻譯測試", "a", {
      heteronyms: [{ definitions: [{ def: "測試。" }] }],
      translation: {
        English: [
          "bean",
          "CL:棵[ke1],粒[li4]",
          "sacrificial vessel",
          "bed (CL:張|张[zhang1])",
          "variant of 罈|坛[tan2]",
          "pen name of (平岡公威|平冈公威, Hiraoka Kimitake)",
        ],
        francais: "haricot",
      },
    });

    const [english, french] = container.querySelectorAll(".fw_def");
    expect(english.textContent).toBe(
      "bean, sacrificial vessel, bed, variant of 罈[tan2], pen name of (平岡公威, Hiraoka Kimitake)",
    );
    expect(french.textContent).toBe("haricot");
  });
});

describe("複製解釋包含音讀層的似／反", () => {
  it.each(["t", "h"] as const)("lang=%s", async (lang) => {
    await renderEntry(`似反複製${lang}`, lang, {
      heteronyms: [
        {
          synonyms: "便衣,便衫",
          antonyms: "制服",
          definitions: [{ type: "名", def: "平常穿的衣服。" }],
        },
        { definitions: [{ type: "動", def: "第二個音讀。" }] },
      ],
    });

    expect(await copyEntry()).toMatch(
      /1\. 平常穿的衣服。\n\n似 ?便衣、便衫\n反 ?制服\n\n.*動\n1\. 第二個音讀。$/s,
    );
  });
});
