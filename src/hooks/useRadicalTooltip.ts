import { useEffect } from "react";
import {
  escapeHtml,
  fetchJsonByToken,
  normalizeRows,
  normalizeTooltipId,
  stripTags,
  type DictionaryDefinition,
  type DictionaryEntryResponse,
} from "../utils/radical-page-utils";
import { rightAngle } from "../utils/ruby2hruby";
import { decorateRuby, formatBopomofo, formatPinyin } from "../utils/bopomofo-pinyin-utils";
import { sanitizeDictionaryHtml } from "../utils/sanitize-dictionary-html";
import { getHingeSegmentAt } from "../utils/hinge";

const ATTR = "data-radical-id";
const RESULT_LINK_SELECTOR = ".result a[href]:not(.xref, .moe-gif, .glyph-info a)";
const LOADING_HTML =
  '<div class="entry"><div class="entry-item"><div class="def">載入中…</div></div></div>';
const EMPTY_HTML =
  '<div class="entry"><div class="entry-item"><div class="def">找不到內容</div></div></div>';

function previewDebugText(input: string, max = 120): string {
  const normalized = String(input || "")
    .replace(/\s+/g, " ")
    .trim();
  return normalized.length > max ? `${normalized.slice(0, max)}...` : normalized;
}

function buildTitleSection(label: string, href: string): string {
  const safeLabel = escapeHtml(label);
  const safeHref = escapeHtml(href);
  return `<div class="title" data-title="${safeLabel}"><span class="h1"><a href="${safeHref}">${safeLabel}</a></span></div>`;
}

function normalizeEntryTitleToken(token: string): string {
  let value = token.replace(/^\//, "").trim();
  if (!value) return "";
  if (value.startsWith("\\")) {
    value = value.slice(1);
  }
  if (/^['!:~]/.test(value)) {
    value = value.slice(1);
  }
  return value;
}

function groupDefinitions(
  definitions: DictionaryDefinition[],
): Map<string, DictionaryDefinition[]> {
  const grouped = new Map<string, DictionaryDefinition[]>();
  for (const definition of definitions) {
    const key = String(definition.type || "").trim();
    const existing = grouped.get(key) || [];
    existing.push(definition);
    grouped.set(key, existing);
  }
  return grouped;
}

function renderPartOfSpeech(typeText: string): string {
  if (!typeText) return "";
  return typeText
    .split(",")
    .map((tag) => stripTags(tag).trim())
    .filter(Boolean)
    .map((tag) => `<span class="part-of-speech">${escapeHtml(tag)}</span>`)
    .join("");
}

function getLangFromToken(token: string): "a" | "t" | "h" | "c" {
  if (token.startsWith("'") || token.startsWith("!")) return "t";
  if (token.startsWith(":")) return "h";
  if (token.startsWith("~")) return "c";
  return "a";
}

async function buildRadicalTooltipHTML(rawId: string): Promise<string> {
  const id = normalizeTooltipId(rawId);
  if (!id) return EMPTY_HTML;

  const langPrefix = id.startsWith("~@")
    ? "~"
    : id.startsWith("'@")
      ? "'"
      : id.startsWith(":@")
        ? ":"
        : id.startsWith("@")
          ? ""
          : null;
  if (langPrefix === null) return EMPTY_HTML;

  const bucketPrefix = `/${langPrefix}@`;
  const tooltipPrefix = `${langPrefix}@`;

  if (id === tooltipPrefix) {
    const data = normalizeRows(await fetchJsonByToken<unknown>(id));
    if (data.length === 0) return EMPTY_HTML;

    let html = `${buildTitleSection("部首表", bucketPrefix)}<div class="entry"><div class="entry-item"><div class="tooltip-scroll">`;
    for (let stroke = 0; stroke < data.length; stroke += 1) {
      const radicals = data[stroke] || [];
      if (radicals.length === 0) continue;
      html += `<div><span class="stroke-count">${stroke}</span><span class="stroke-list">`;
      for (const radical of radicals) {
        html += `<a href="${bucketPrefix}${encodeURIComponent(radical)}" class="stroke-char">${escapeHtml(radical)}</a>`;
      }
      html += "</span></div>";
    }
    html += "</div></div></div>";
    return html;
  }

  const remainder = id.startsWith(tooltipPrefix) ? id.slice(tooltipPrefix.length) : "";
  const radical = remainder ? decodeURIComponent(remainder) : "";
  if (!radical) return EMPTY_HTML;

  const token = `${tooltipPrefix}${radical}`;
  const data = normalizeRows(await fetchJsonByToken<unknown>(token));
  if (data.length === 0) return EMPTY_HTML;

  const entryPrefix = `/${langPrefix}`;
  const bucketHref = `${bucketPrefix}${encodeURIComponent(radical)}`;
  let html = `${buildTitleSection(`${radical} 部`, bucketHref)}<div class="entry"><div class="entry-item"><div class="tooltip-scroll">`;
  for (let stroke = 0; stroke < Math.min(data.length, 8); stroke += 1) {
    const chars = data[stroke] || [];
    if (chars.length === 0) continue;
    const strokeLabel = langPrefix === ":" ? `總筆畫 ${stroke}` : String(stroke);
    html += `<div><span class="stroke-count">${strokeLabel}</span><span class="stroke-list">`;
    for (const char of chars.slice(0, 15)) {
      html += `<a href="${entryPrefix}${encodeURIComponent(char)}" class="stroke-char">${escapeHtml(char)}</a>`;
    }
    if (chars.length > 15) {
      html += `<span class="stroke-list-more">（還有 ${chars.length - 15} 個字）</span>`;
    }
    html += "</span></div>";
  }
  html += "</div></div></div>";
  return html;
}

async function buildEntryTooltipHTML(rawToken: string): Promise<string> {
  const token = normalizeTooltipId(rawToken).replace(/^\//, "");
  if (!token) return EMPTY_HTML;
  const lang = getLangFromToken(token);
  console.debug("[tooltip-entry] token resolved", {
    rawToken,
    normalizedToken: token,
    lang,
  });

  const entry = await fetchJsonByToken<DictionaryEntryResponse>(token);
  if (!entry) {
    const label = normalizeEntryTitleToken(token) || token;
    return `${buildTitleSection(label, `/${token}`)}${EMPTY_HTML}`;
  }

  const title = stripTags(String(entry.title || normalizeEntryTitleToken(token) || token));
  const heteronym = Array.isArray(entry.heteronyms) ? entry.heteronyms[0] : undefined;
  const definitions = Array.isArray(heteronym?.definitions) ? heteronym.definitions : [];
  const grouped = groupDefinitions(definitions);
  const rubyData = decorateRuby({
    LANG: lang,
    title,
    bopomofo: heteronym?.bopomofo,
    pinyin: heteronym?.pinyin,
    trs: heteronym?.trs,
  });

  const itemsHtml = Array.from(grouped.entries())
    .slice(0, 4)
    .map(([type, items]) => {
      const partOfSpeech = renderPartOfSpeech(type);
      const listHtml = items
        .slice(0, 6)
        .map(
          (item) =>
            `<li><p class="definition"><span class="def">${escapeHtml(stripTags(String(item.def || "")))}</span></p></li>`,
        )
        .join("");
      if (!listHtml) {
        return "";
      }
      return `<div class="entry-item">${partOfSpeech}<ol>${listHtml}</ol></div>`;
    })
    .join("");

  let titleHtml = "";
  if (lang === "h") {
    const safeTitle = escapeHtml(title);
    titleHtml = `<span class="h1"><a href="./#:${safeTitle}">${safeTitle}</a></span>`;
  } else if (rubyData.ruby) {
    const hruby = rightAngle(rubyData.ruby);
    titleHtml = `<span class="h1">${hruby}</span>`;
  } else {
    const safeTitle = escapeHtml(title);
    titleHtml = `<span class="h1"><a href="./#${safeTitle}">${safeTitle}</a></span>`;
  }
  const youyinHtml = rubyData.youyin
    ? `<small class="youyin">${escapeHtml(stripTags(rubyData.youyin))}</small>`
    : "";

  const showPinyin = lang !== "h";
  let pronunciationHtml = "";
  if (showPinyin && (heteronym?.bopomofo || heteronym?.pinyin || rubyData.bAlt || rubyData.pAlt)) {
    const cnClass = rubyData.cnSpecific ? ` ${rubyData.cnSpecific}` : "";
    const altCnBlock =
      rubyData.cnSpecific && rubyData.pinyin && rubyData.bopomofo
        ? `<small class="alternative cn-specific">${showPinyin ? `<span class="pinyin">${formatPinyin(rubyData.pinyin)}</span>` : ""}<span class="bopomofo">${formatBopomofo(rubyData.bopomofo)}</span></small>`
        : "";
    const mainBpmf = heteronym?.bopomofo
      ? `<span class="bopomofo">${formatBopomofo(heteronym.bopomofo)}</span>`
      : "";
    const mainPinyin =
      showPinyin && (heteronym?.pinyin || heteronym?.trs)
        ? `<span class="pinyin">${formatPinyin(heteronym.pinyin || heteronym.trs || "")}</span>`
        : "";
    const altBlock =
      rubyData.bAlt || rubyData.pAlt
        ? `<small class="alternative">${showPinyin && rubyData.pAlt ? `<span class="pinyin">${formatPinyin(rubyData.pAlt)}</span>` : ""}${rubyData.bAlt ? `<span class="bopomofo">${formatBopomofo(rubyData.bAlt)}</span>` : ""}</small>`
        : "";
    pronunciationHtml = `<div class="bopomofo${cnClass}">${altCnBlock}<div class="main-pronunciation">${mainBpmf}${mainPinyin}</div>${altBlock}</div>`;
    console.debug("[tooltip-entry] pronunciation decision", {
      token,
      lang,
      showPinyin,
      hasBopomofo: Boolean(heteronym?.bopomofo),
      hasPinyin: Boolean(heteronym?.pinyin || heteronym?.trs),
      pronunciationPreview: previewDebugText(pronunciationHtml),
    });
  }

  const content = itemsHtml || '<div class="entry-item"><div class="def">找不到內容</div></div>';
  return `<div class="title" data-title="${escapeHtml(title)}">${titleHtml}${youyinHtml}</div>${pronunciationHtml}<div class="entry">${content}</div>`;
}

function resolveTooltipIdFromHref(rawHref: string | null): string {
  const href = String(rawHref || "").trim();
  if (!href) return "";
  if (/^(?:https?:|mailto:|tel:|javascript:)/i.test(href)) return "";
  return normalizeTooltipId(href);
}

function shouldUseRadicalTooltip(id: string): boolean {
  return id.startsWith("@") || id.startsWith("~@") || id.startsWith("'@") || id.startsWith(":@");
}

interface TooltipTarget {
  anchor: HTMLAnchorElement;
  id: string;
}

function resolveTooltipTarget(target: EventTarget | null): TooltipTarget | null {
  if (!(target instanceof Element)) return null;
  if (target.closest(".single-char-stroke-trigger")) return null;

  const customAnchor = target.closest(`[${ATTR}]`);
  if (customAnchor instanceof HTMLAnchorElement) {
    const id = String(customAnchor.getAttribute(ATTR) || "").trim();
    if (!id) return null;
    return { anchor: customAnchor, id };
  }

  const fallbackAnchor = target.closest(RESULT_LINK_SELECTOR);
  if (!(fallbackAnchor instanceof HTMLAnchorElement)) return null;
  const id = resolveTooltipIdFromHref(fallbackAnchor.getAttribute("href"));
  if (!id) return null;
  return { anchor: fallbackAnchor, id };
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

type TooltipVerticalPlacement = "above" | "below";

function isTouchCapablePlatform(): boolean {
  if (typeof window === "undefined") return false;

  // 任何可觸控能力都視為觸控平台，避免 tooltip 在行動/混合裝置卡住無法關閉。
  const hasTouchEvent = "ontouchstart" in window;
  const maxTouchPoints = typeof navigator !== "undefined" ? navigator.maxTouchPoints || 0 : 0;
  const hasAnyCoarsePointer = window.matchMedia?.("(any-pointer: coarse)").matches ?? false;
  const hasCoarsePointer = window.matchMedia?.("(pointer: coarse)").matches ?? false;

  return hasTouchEvent || maxTouchPoints > 0 || hasAnyCoarsePointer || hasCoarsePointer;
}

function resolveTooltipTop(
  anchorRect: DOMRect,
  tooltipHeight: number,
  preferredPlacement?: TooltipVerticalPlacement,
): { top: number; placement: TooltipVerticalPlacement } {
  const gap = 12;
  const viewportHeight = Math.max(
    document.documentElement.clientHeight || 0,
    window.innerHeight || 0,
  );
  const segment = getHingeSegmentAt(
    anchorRect.left + anchorRect.width / 2,
    anchorRect.top + anchorRect.height / 2,
    window.innerWidth || 0,
    viewportHeight,
  );
  const spaceBelow = segment.bottom - anchorRect.bottom;
  const spaceAbove = anchorRect.top - segment.top;
  const canPlaceBelow = spaceBelow >= tooltipHeight + gap;
  const canPlaceAbove = spaceAbove >= tooltipHeight + gap;

  if (preferredPlacement === "below" && canPlaceBelow) {
    return { top: anchorRect.bottom + gap, placement: "below" };
  }
  if (preferredPlacement === "above" && canPlaceAbove) {
    return { top: anchorRect.top - tooltipHeight - gap, placement: "above" };
  }

  if (canPlaceBelow) {
    return { top: anchorRect.bottom + gap, placement: "below" };
  }
  if (canPlaceAbove) {
    return { top: anchorRect.top - tooltipHeight - gap, placement: "above" };
  }

  if (spaceAbove > spaceBelow) {
    return { top: anchorRect.top - tooltipHeight - gap, placement: "above" };
  }
  return { top: anchorRect.bottom + gap, placement: "below" };
}

export function useRadicalTooltip(): void {
  useEffect(() => {
    // 觸控裝置不顯示 tooltip（無法關閉）
    if (isTouchCapablePlatform()) {
      return;
    }

    let tooltipEl: HTMLDivElement | null = null;
    let showTimer: number | null = null;
    let hideTimer: number | null = null;
    let currentId = "";
    let currentAnchor: HTMLAnchorElement | null = null;
    const cache = new Map<string, string>();
    // 換頁剛收掉 tooltip 後，短時間內阻擋「新內容出現在游標下方時瀏覽器自動補發的
    // mouseover」把 tooltip 重新打開（否則會在左上角閃現一下）。
    const SUPPRESS_REOPEN_MS = 300;
    let suppressShow = false;
    let suppressTimer: number | null = null;

    const clearShowTimer = () => {
      if (showTimer != null) {
        window.clearTimeout(showTimer);
        showTimer = null;
      }
    };

    const clearHideTimer = () => {
      if (hideTimer != null) {
        window.clearTimeout(hideTimer);
        hideTimer = null;
      }
    };

    const createTooltip = (): HTMLDivElement => {
      if (tooltipEl) return tooltipEl;
      const element = document.createElement("div");
      element.className = "ui-tooltip prefer-pinyin-true";
      element.style.position = "absolute";
      element.style.display = "none";
      element.style.zIndex = "9999";
      element.innerHTML = EMPTY_HTML;
      element.addEventListener("mouseenter", clearHideTimer);
      element.addEventListener("mouseleave", () => {
        clearHideTimer();
        hideTimer = window.setTimeout(() => {
          if (tooltipEl) {
            tooltipEl.style.display = "none";
          }
          currentId = "";
          currentAnchor = null;
        }, 50);
      });
      document.body.appendChild(element);
      tooltipEl = element;
      return element;
    };

    const positionTooltip = (
      anchor: HTMLAnchorElement,
      options?: {
        preferredPlacement?: TooltipVerticalPlacement;
      },
    ): TooltipVerticalPlacement => {
      const element = createTooltip();
      const rect = anchor.getBoundingClientRect();
      const scrollX = window.pageXOffset || document.documentElement.scrollLeft || 0;
      const scrollY = window.pageYOffset || document.documentElement.scrollTop || 0;
      const viewportWidth = Math.max(
        document.documentElement.clientWidth || 0,
        window.innerWidth || 0,
      );
      const viewportHeight = Math.max(
        document.documentElement.clientHeight || 0,
        window.innerHeight || 0,
      );
      // 有鉸鏈時，tooltip 只能放在錨點所在的區段內，不可跨過間隙。
      const segment = getHingeSegmentAt(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
        viewportWidth,
        viewportHeight,
      );
      element.style.maxWidth = segment.hinged
        ? `${Math.min(360, segment.right - segment.left - 16)}px`
        : "";
      element.style.maxHeight = segment.hinged ? `${segment.bottom - segment.top - 16}px` : "";
      const tooltipWidth = element.offsetWidth || 240;
      const tooltipHeight = element.offsetHeight || 160;

      const minX = scrollX + segment.left + 8;
      let maxX = scrollX + Math.max(segment.right - tooltipWidth - 8, segment.left + 8);
      if (maxX < minX) maxX = minX;

      const minY = scrollY + segment.top + 8;
      let maxY = scrollY + Math.max(segment.bottom - tooltipHeight - 8, segment.top + 8);
      if (maxY < minY) maxY = minY;

      const desiredX = scrollX + rect.left + rect.width / 2 - tooltipWidth / 2;
      const vertical = resolveTooltipTop(rect, tooltipHeight, options?.preferredPlacement);
      const desiredY = scrollY + vertical.top;

      element.style.left = `${clamp(desiredX, minX, maxX)}px`;
      element.style.top = `${clamp(desiredY, minY, maxY)}px`;
      return vertical.placement;
    };

    const showTooltip = async (anchor: HTMLAnchorElement, rawId: string) => {
      const id = String(rawId || "").trim();
      if (!id) return;

      currentId = id;
      currentAnchor = anchor;
      const element = createTooltip();
      element.innerHTML = LOADING_HTML;
      element.style.display = "block";
      // 先以預估高度決定上/下方向，但實際位置仍用「載入中」真實高度計算。
      const loadingPlacement = resolveTooltipTop(anchor.getBoundingClientRect(), 220).placement;
      positionTooltip(anchor, { preferredPlacement: loadingPlacement });

      const cacheKey = id;
      let html = cache.get(cacheKey);
      if (!html) {
        if (id.startsWith("entry:")) {
          const entryTarget = id.slice(6).trim() || anchor.getAttribute("href") || "";
          console.debug("[tooltip-entry] entry route", {
            id,
            entryTarget,
            anchorHref: anchor.getAttribute("href") || "",
          });
          html = await buildEntryTooltipHTML(entryTarget);
        } else if (shouldUseRadicalTooltip(id)) {
          html = await buildRadicalTooltipHTML(id);
        } else {
          html = await buildEntryTooltipHTML(id);
        }
        cache.set(cacheKey, html || EMPTY_HTML);
      }

      if (!tooltipEl || currentId !== id) return;
      tooltipEl.innerHTML = sanitizeDictionaryHtml(html || EMPTY_HTML);
      tooltipEl.style.display = "block";
      if (currentAnchor) {
        positionTooltip(currentAnchor, { preferredPlacement: loadingPlacement });
      }
    };

    const hideTooltip = () => {
      if (!tooltipEl) return;
      tooltipEl.style.display = "none";
      currentId = "";
      currentAnchor = null;
    };

    // 由 DictionaryPage 在「不換頁路由」跳轉前派發 moedict:dismiss-tooltip 事件呼叫：
    // 立即收掉殘留 tooltip，並在 SUPPRESS_REOPEN_MS 內阻擋重開——換頁後新內容會出現在
    // 游標下方，瀏覽器會自動補一個 mouseover，若不擋會立刻把 tooltip 重新打開（左上角閃現）。
    const dismissTooltip = () => {
      clearShowTimer();
      clearHideTimer();
      hideTooltip();
      suppressShow = true;
      if (suppressTimer != null) window.clearTimeout(suppressTimer);
      suppressTimer = window.setTimeout(() => {
        suppressShow = false;
        suppressTimer = null;
      }, SUPPRESS_REOPEN_MS);
    };

    const onMouseOver = (event: MouseEvent) => {
      if (suppressShow) return;
      const target = resolveTooltipTarget(event.target);
      if (!target) return;

      clearHideTimer();
      clearShowTimer();
      showTimer = window.setTimeout(() => {
        showTooltip(target.anchor, target.id).catch(() => {
          if (tooltipEl) {
            tooltipEl.innerHTML = EMPTY_HTML;
            tooltipEl.style.display = "block";
          }
        });
      }, 120);
    };

    const onMouseOut = (event: MouseEvent) => {
      if (!resolveTooltipTarget(event.target)) return;
      clearShowTimer();

      const related = event.relatedTarget;
      if (related instanceof Element && related.closest(".ui-tooltip")) {
        return;
      }

      clearHideTimer();
      hideTimer = window.setTimeout(hideTooltip, 150);
    };

    const refreshPosition = () => {
      if (!tooltipEl || tooltipEl.style.display !== "block" || !currentAnchor || !currentId) {
        return;
      }
      positionTooltip(currentAnchor);
    };

    document.addEventListener("mouseover", onMouseOver);
    document.addEventListener("mouseout", onMouseOut);
    // 換頁（不換頁路由）時由 DictionaryPage 派發此事件，收掉殘留 tooltip 並短暫阻擋重開
    document.addEventListener("moedict:dismiss-tooltip", dismissTooltip);
    window.addEventListener("scroll", refreshPosition, true);
    window.addEventListener("resize", refreshPosition);

    return () => {
      clearShowTimer();
      clearHideTimer();
      document.removeEventListener("mouseover", onMouseOver);
      document.removeEventListener("mouseout", onMouseOut);
      document.removeEventListener("moedict:dismiss-tooltip", dismissTooltip);
      if (suppressTimer != null) window.clearTimeout(suppressTimer);
      window.removeEventListener("scroll", refreshPosition, true);
      window.removeEventListener("resize", refreshPosition);
      if (tooltipEl) {
        tooltipEl.remove();
        tooltipEl = null;
      }
    };
  }, []);
}
