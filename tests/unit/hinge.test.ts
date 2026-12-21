import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { getHingeSegmentAt, startHingeObserver } from "../../src/utils/hinge";
import {
  getScrollTop,
  isScrollOwnerTarget,
  restoreScrollPosition,
  syncScrollOwner,
} from "../../src/utils/scroll-position";

const root = document.documentElement;
const panel = { x: 0, y: 0, width: 398, height: 320 };
const resize = () => window.dispatchEvent(new Event("resize"));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete root.dataset.moeHinge;
  root.removeAttribute("data-moe-scroll-pane");
  root.style.removeProperty("--moe-scroll-pane-top");
  root.style.removeProperty("--moe-hinge-start");
  root.style.removeProperty("--moe-hinge-end");
  document.getElementById("main-content")?.remove();
});

describe("foldable viewport", () => {
  it("keeps floating controls on the anchor's side of a physical gap", () => {
    const viewport = { segments: [panel, { ...panel, x: 422 }] };
    vi.stubGlobal("viewport", viewport);
    const stop = startHingeObserver();
    try {
      expect(getHingeSegmentAt(10, 20, 820, 320)).toMatchObject({ right: 398, hinged: true });
      expect(getHingeSegmentAt(500, 20, 820, 320)).toMatchObject({ left: 422, hinged: true });
      viewport.segments = [panel, { ...panel, y: 340 }];
      resize();
      expect(getHingeSegmentAt(50, 80, 398, 660)).toMatchObject({ bottom: 320 });
      expect(getHingeSegmentAt(50, 400, 398, 660)).toMatchObject({ top: 340 });
      viewport.segments = [panel, { ...panel, x: 398 }];
      resize();
      expect(getHingeSegmentAt(100, 80, 796, 320)).toEqual({
        left: 0,
        top: 0,
        right: 796,
        bottom: 320,
        hinged: false,
      });
    } finally {
      stop();
    }
    viewport.segments = [panel, { ...panel, x: 422 }];
    resize();
    expect(root.dataset.moeHinge).toBeUndefined();
  });

  it("leaves geometry supplied by the native shell alone during resize", () => {
    root.dataset.moeHinge = "vertical";
    root.style.setProperty("--moe-hinge-start", "390px");
    root.style.setProperty("--moe-hinge-end", "410px");
    const stop = startHingeObserver();
    try {
      resize();
      expect(getHingeSegmentAt(480, 90, 800, 600).left).toBe(410);
      delete root.dataset.moeHinge;
      expect(getHingeSegmentAt(480, 90, 800, 600).hinged).toBe(false);
    } finally {
      stop();
    }
  });

  it("does not split a viewport with more than two segments", () => {
    vi.stubGlobal("viewport", { segments: [panel, { ...panel, x: 422 }, { ...panel, x: 844 }] });
    const stop = startHingeObserver();
    try {
      expect(root.dataset.moeHinge).toBeUndefined();
    } finally {
      stop();
    }
  });

  it("moves the reading position to the lower pane and back without using sidebar scrolls", () => {
    const main = document.createElement("main");
    main.id = "main-content";
    document.body.append(main);
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    vi.stubGlobal("scrollY", 240);
    vi.spyOn(main, "scrollTo").mockImplementation((_x, y) => {
      main.scrollTop = y ?? 0;
    });
    expect(getScrollTop()).toBe(240);
    expect(isScrollOwnerTarget(document)).toBe(true);
    root.dataset.moeHinge = "horizontal";
    syncScrollOwner();
    expect(main.scrollTop).toBe(240);
    expect(isScrollOwnerTarget(main)).toBe(true);
    expect(isScrollOwnerTarget(document.body)).toBe(false);
    main.scrollTop = 360;
    expect(getScrollTop()).toBe(360);
    root.style.setProperty("--moe-hinge-end", "412px");
    syncScrollOwner();
    expect(main.scrollTop).toBe(360);
    expect(root.style.getPropertyValue("--moe-scroll-pane-top")).toBe("412px");
    delete root.dataset.moeHinge;
    syncScrollOwner();
    expect(scrollTo).toHaveBeenLastCalledWith(0, 360);
    expect(main.scrollTop).toBe(0);
  });

  it("restores the document if the content pane has not mounted yet", () => {
    root.dataset.moeHinge = "horizontal";
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    vi.stubGlobal("scrollY", 160);
    syncScrollOwner();
    expect(scrollTo).toHaveBeenLastCalledWith(0, 160);
    delete root.dataset.moeHinge;
    syncScrollOwner();
    expect(scrollTo).toHaveBeenLastCalledWith(0, 160);
  });

  it("restores history against the available height of the lower pane", async () => {
    const main = document.createElement("main");
    main.id = "main-content";
    document.body.append(main);
    root.dataset.moeHinge = "horizontal";
    vi.spyOn(main, "scrollHeight", "get").mockReturnValue(1400);
    vi.spyOn(main, "clientHeight", "get").mockReturnValue(400);
    vi.stubGlobal("scrollTo", vi.fn());
    syncScrollOwner();
    const move = vi.spyOn(main, "scrollTo");
    await new Promise<void>((done) => restoreScrollPosition(800, done));
    expect(move).toHaveBeenCalledWith(0, 800);
  });
});
