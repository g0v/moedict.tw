/**
 * 摺疊螢幕鉸鏈契約（web 與原生共用）。
 *
 * - `document.documentElement.dataset.moeHinge`：`"vertical"`（左右兩區段，折痕為直線）、
 *   `"horizontal"`（上下兩區段，折痕為橫線）；沒有實際遮擋的間隙時不設定此屬性。
 * - `--moe-hinge-start`／`--moe-hinge-end`：間隙在該軸上的起點與終點，以 viewport 的
 *   CSS px 長度表示（例如 `338px`）。
 *
 * 原生端（Android）只透過 evaluateJavascript 單向寫入或清除上述三個值。
 * 這裡在瀏覽器提供 `window.viewport.segments` 時自行觀察並寫入同樣的值，但只會
 * 改動或清除「自己寫過」的值，不會蓋掉原生端擁有的值。
 */

interface ViewportSegment {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface Hinge {
  readonly orientation: "vertical" | "horizontal";
  readonly start: number;
  readonly end: number;
}

interface HingeValues {
  readonly orientation: string;
  readonly start: string;
  readonly end: string;
}

const START_PROPERTY = "--moe-hinge-start";
const END_PROPERTY = "--moe-hinge-end";
const NO_HINGE: HingeValues = { orientation: "", start: "", end: "" };

let written: HingeValues = NO_HINGE;

function readViewportHinge(): Hinge | null {
  const segments = (
    window as Window & { viewport?: { segments?: readonly ViewportSegment[] | null } }
  ).viewport?.segments;
  const first = segments?.[0];
  const second = segments?.[1];
  if (!first || !second || segments?.length !== 2) return null;
  if (second.x - (first.x + first.width) > 0) {
    return { orientation: "vertical", start: first.x + first.width, end: second.x };
  }
  if (second.y - (first.y + first.height) > 0) {
    return { orientation: "horizontal", start: first.y + first.height, end: second.y };
  }
  return null;
}

function readDocumentValues(): HingeValues {
  const root = document.documentElement;
  return {
    orientation: root.dataset.moeHinge ?? "",
    start: root.style.getPropertyValue(START_PROPERTY).trim(),
    end: root.style.getPropertyValue(END_PROPERTY).trim(),
  };
}

function sameValues(a: HingeValues, b: HingeValues): boolean {
  return a.orientation === b.orientation && a.start === b.start && a.end === b.end;
}

function syncHinge(): void {
  const current = readDocumentValues();
  // 目前的值既不是空的、也不是我們上次寫入的，代表原生端擁有它。
  if (!sameValues(current, NO_HINGE) && !sameValues(current, written)) return;

  const root = document.documentElement;
  const hinge = readViewportHinge();
  if (hinge) {
    root.dataset.moeHinge = hinge.orientation;
    root.style.setProperty(START_PROPERTY, `${hinge.start}px`);
    root.style.setProperty(END_PROPERTY, `${hinge.end}px`);
  } else {
    delete root.dataset.moeHinge;
    root.style.removeProperty(START_PROPERTY);
    root.style.removeProperty(END_PROPERTY);
  }
  written = readDocumentValues();
}

/** 開始觀察 viewport segments 並同步鉸鏈契約；回傳停止觀察的函式。 */
export function startHingeObserver(): () => void {
  const queries = [
    window.matchMedia("(horizontal-viewport-segments: 2)"),
    window.matchMedia("(vertical-viewport-segments: 2)"),
  ];
  window.addEventListener("resize", syncHinge);
  for (const query of queries) query.addEventListener("change", syncHinge);
  syncHinge();
  return () => {
    window.removeEventListener("resize", syncHinge);
    for (const query of queries) query.removeEventListener("change", syncHinge);
  };
}

export interface ViewportSegmentBounds {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  /** 目前有鉸鏈（邊界已被間隙截斷）。 */
  readonly hinged: boolean;
}

/** 依鉸鏈契約，回傳 viewport 內包含 (x, y) 的那個區段；沒有鉸鏈時就是整個 viewport。 */
export function getHingeSegmentAt(
  x: number,
  y: number,
  viewportWidth: number,
  viewportHeight: number,
): ViewportSegmentBounds {
  const root = document.documentElement;
  const orientation = root.dataset.moeHinge;
  const style = getComputedStyle(root);
  const start = Number.parseFloat(style.getPropertyValue(START_PROPERTY));
  const end = Number.parseFloat(style.getPropertyValue(END_PROPERTY));
  const whole = { left: 0, top: 0, right: viewportWidth, bottom: viewportHeight, hinged: false };
  if (!Number.isFinite(start) || !Number.isFinite(end)) return whole;
  if (orientation === "vertical") {
    return x < start
      ? { ...whole, right: start, hinged: true }
      : { ...whole, left: end, hinged: true };
  }
  if (orientation === "horizontal") {
    return y < start
      ? { ...whole, bottom: start, hinged: true }
      : { ...whole, top: end, hinged: true };
  }
  return whole;
}
