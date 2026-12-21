/**
 * Regression: the Worker must serve the local-edited stroke-animation loader
 * (not proxy through to a stale R2 copy) and that JS must embed the inline
 * SVG spinner instead of the FontAwesome <i class="icon-spinner"> webfont.
 *
 * Background: in production the asset is stored in R2 and last-modified stamps
 * drift from the checked-in source. A regression here (stale R2 upload) is
 * what motivated this suite.
 *
 * Also covers the Task 1 R2 release-fallback paths:
 * - HTML shell: SITE_ASSETS non-OK/throw → tagged R2 → 503
 * - Immutable asset: SITE_ASSETS non-OK/throw → global immutable R2
 * - Tag-absent → skip R2 → 503
 * - HEAD / If-None-Match 304 on R2-served objects
 */

import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { fetchFromServer } from "./_harness";
import { collectDictionaryFixtures } from "../helpers/fixtures";
import { startTestServer, type TestServer } from "../helpers/miniflare-server";

describe("/assets/js/jquery.strokeWords.js", () => {
  it("serves the local-edited loader JS via the ASSETS binding", async () => {
    const res = await fetchFromServer("/assets/js/jquery.strokeWords.js");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type") ?? "").toMatch(/javascript/);
  });

  it("embeds the inline SVG spinner (moe-stroke-loader-spinner)", async () => {
    const res = await fetchFromServer("/assets/js/jquery.strokeWords.js");
    const body = await res.text();
    expect(body).toMatch(/<svg[^>]*class=\\"moe-stroke-loader-spinner/);
    expect(body).toContain('viewBox=\\"0 0 1568 1792\\"');
  });

  it('never falls back to the webfont <i class="icon-spinner"> markup', async () => {
    const res = await fetchFromServer("/assets/js/jquery.strokeWords.js");
    const body = await res.text();
    expect(body).not.toMatch(/class=\\"icon-spinner/);
    expect(body).not.toMatch(/\bicon-spin\b/);
  });

  // Issue #76: missing stroke-json data must render an explicit, accessible
  // "not found" indicator instead of silently fading a blank canvas to 50%
  // opacity (the old "opacity treatment" Audrey asked to replace with
  // something clearer, e.g. a question mark).
  it("ships the accessible stroke-missing badge (not the bare opacity fade)", async () => {
    const res = await fetchFromServer("/assets/js/jquery.strokeWords.js");
    const body = await res.text();
    expect(body).toContain('class=\\"stroke-missing-badge\\"');
    expect(body).toContain('class=\\"stroke-missing-mark\\"');
    expect(body).toMatch(/aria-label/);
    expect(body).toContain('role: "img"');
  });

  it("no longer resolves the fail path with an opacity-only fade as the sole indicator", async () => {
    const res = await fetchFromServer("/assets/js/jquery.strokeWords.js");
    const body = await res.text();
    // The fadeTo("fast", 0.5, ...) call itself was removed from the fail
    // branch — the canvas is hidden outright and replaced by the badge.
    expect(body).not.toMatch(/fadeTo\("fast", 0\.5/);
  });
});

// ── Task 1: R2 release fallback integration tests ─────────────────────
//
// These tests spin up a local Miniflare with CF_VERSION_METADATA bound so
// the fallback code can construct `releases/<tag>/...` R2 keys. The global
// integration server has no version_metadata binding (tag-absent path).

const TEST_TAG = "test-release-001";
const TEST_VERSION_ID = "v-uuid-abc123";
const SHELL_HTML =
  '<!doctype html><html><head><title>萌典</title></head><body><div id="app"></div></body></html>';
const IMMUTABLE_JS = "console.log('immutable-bundle');";
// scripts/lib/r2-upload.mjs enumerates dist/client/** with real filesystem
// paths (raw UTF-8, never percent-encoded) -- seeded here under the same
// raw-CJK relative path a real release publish would use, to exercise the
// #153 decode-before-lookup fix end-to-end through the real Miniflare
// dispatch (worker/index.ts → serveAssetWithFallback), not just the direct
// unit-test call in tests/unit/release-fallback.test.ts.
const GUIDE_IMAGE_REL_PATH = "images/guide/多重表記_resized.jpg";
const GUIDE_IMAGE_BYTES = new TextEncoder().encode("fake-jpeg-bytes");

let taggedServer: TestServer | null = null;

async function getTaggedServer(): Promise<TestServer> {
  if (taggedServer) return taggedServer;
  const server = await startTestServer({
    // Only the entry shell needs dictionary data. Release assets are seeded below.
    fixtures: collectDictionaryFixtures(),
    versionMetadata: { id: TEST_VERSION_ID, tag: TEST_TAG, timestamp: "2026-07-12T00:00:00Z" },
  });
  // Seed R2 with release-scoped index.html and an immutable hashed asset.
  const bucket = (await server.mf.getR2Bucket("ASSETS")) as unknown as {
    put(
      key: string,
      value: ArrayBuffer,
      options?: { httpMetadata?: { contentType?: string } },
    ): Promise<unknown>;
  };
  await bucket.put(`releases/${TEST_TAG}/index.html`, new TextEncoder().encode(SHELL_HTML).buffer, {
    httpMetadata: { contentType: "text/html; charset=utf-8" },
  });
  await bucket.put(
    "immutable/assets/index-AbCdEfGh.js",
    new TextEncoder().encode(IMMUTABLE_JS).buffer,
    { httpMetadata: { contentType: "application/javascript; charset=utf-8" } },
  );
  await bucket.put(
    `releases/${TEST_TAG}/${GUIDE_IMAGE_REL_PATH}`,
    GUIDE_IMAGE_BYTES.buffer as ArrayBuffer,
    { httpMetadata: { contentType: "image/jpeg" } },
  );
  taggedServer = server;
  return server;
}

beforeAll(async () => {
  // Finish seeding before requests can race to create a second server.
  await getTaggedServer();
});

// Clean up after all tests in this describe block.
afterAll(async () => {
  if (taggedServer) {
    await taggedServer.stop();
    taggedServer = null;
  }
});

async function fetchFromTaggedServer(path: string, init?: RequestInit): Promise<Response> {
  const server = await getTaggedServer();
  return fetch(`${server.url.toString().replace(/\/+$/, "")}${path}`, init);
}

describe("R2 shell fallback (tagged release)", () => {
  it("serves index.html from tagged R2 when SITE_ASSETS is unavailable", async () => {
    // No SITE_ASSETS binding → falls through to R2 releases/<tag>/index.html
    const res = await fetchFromTaggedServer("/");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/html/);
    expect(res.headers.get("X-Moedict-Shell-Source")).toBe("r2-release");
    expect(res.headers.get("X-Moedict-Version")).toBe(TEST_VERSION_ID);
    expect(res.headers.get("X-Moedict-Release")).toBe(TEST_TAG);
    const body = await res.text();
    expect(body).toContain("萌典");
  });

  it("returns 503 recovery when tag is absent (global server has no CF_VERSION_METADATA)", async () => {
    // The global integration server has no version_metadata binding.
    const res = await fetchFromServer("/");
    expect(res.status).toBe(503);
    expect(res.headers.get("X-Moedict-Shell-Source")).toBe("recovery");
    expect(res.headers.get("X-Moedict-Version")).toBe("unknown");
    expect(res.headers.get("X-Moedict-Release")).toBeNull();
    expect(res.headers.get("Retry-After")).toBe("5");
    const body = await res.text();
    expect(body).toContain("萌典");
    expect(body).toMatch(/refresh.*5/);
  });

  it("serves HEAD request from tagged R2 with empty body", async () => {
    const res = await fetchFromTaggedServer("/", { method: "HEAD" });
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Moedict-Shell-Source")).toBe("r2-release");
    expect(await res.text()).toBe("");
  });

  // R4: entry-shaped paths must keep the soft-200 SPA-shell behavior only
  // when the word actually resolves; unknown words get a real 404 status
  // with the same shell body so client-side fallbacks still hydrate.
  it("serves a valid entry path (/萌) as 200 + shell", async () => {
    const res = await fetchFromTaggedServer("/%E8%90%8C");
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Moedict-Shell-Source")).toBe("r2-release");
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.headers.get("x-robots-tag")).toBeNull();
    expect(await res.text()).not.toContain('name="robots"');
  });

  it("returns 404 (not soft-200) for an unknown word path like /garbage", async () => {
    const res = await fetchFromTaggedServer("/garbage");
    expect(res.status).toBe(404);
    // Shell body preserved under the corrected status + no-store.
    expect(res.headers.get("content-type")).toContain("text/html");
    const body = await res.text();
    expect(body).toContain("<html");
    expect(res.headers.get("cache-control")).toBe("no-store");
    // Neutral, noindex head: the requested text never reaches <title>/og:*.
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    expect(body).toContain('<meta name="robots" content="noindex" />');
    expect(body).not.toContain("garbage");
  });

  it("returns 304 when If-None-Match matches the R2 ETag", async () => {
    // First request to get the ETag
    const res1 = await fetchFromTaggedServer("/");
    const etag = res1.headers.get("etag");
    expect(etag).toBeTruthy();

    // Second request with If-None-Match should return 304
    const res2 = await fetchFromTaggedServer("/", {
      headers: { "If-None-Match": etag! },
    });
    expect(res2.status).toBe(304);
    expect(res2.headers.get("X-Moedict-Shell-Source")).toBe("r2-release");
  });
});

describe("R2 immutable asset fallback", () => {
  it("serves hashed /assets/* from global immutable R2 when SITE_ASSETS is unavailable", async () => {
    // /assets/index-AbCdEfGh.js matches isImmutableAsset (exactly 8-char base64url hash)
    // and should be served from immutable/assets/index-AbCdEfGh.js
    const res = await fetchFromTaggedServer("/assets/index-AbCdEfGh.js");
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Moedict-Asset-Source")).toBe("r2-immutable");
    expect(res.headers.get("Cache-Control")).toContain("immutable");
    const body = await res.text();
    expect(body).toBe(IMMUTABLE_JS);
  });

  it("returns HEAD for immutable asset with empty body", async () => {
    const res = await fetchFromTaggedServer("/assets/index-AbCdEfGh.js", {
      method: "HEAD",
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Moedict-Asset-Source")).toBe("r2-immutable");
    expect(await res.text()).toBe("");
  });
});

describe("R2 release fallback for CJK/percent-encoded asset paths (#153)", () => {
  it("serves a percent-encoded CJK guide image from R2 release when SITE_ASSETS is unavailable", async () => {
    const encodedPath = `/${GUIDE_IMAGE_REL_PATH.split("/").map(encodeURIComponent).join("/")}`;
    const res = await fetchFromTaggedServer(encodedPath);
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Moedict-Asset-Source")).toBe("r2-release");
    expect(res.headers.get("content-type")).toMatch(/image\/jpeg/);
    const buf = new Uint8Array(await res.arrayBuffer());
    expect(buf).toEqual(GUIDE_IMAGE_BYTES);
  });

  it("serves the same guide image when the request path arrives as raw UTF-8", async () => {
    const res = await fetchFromTaggedServer(`/${GUIDE_IMAGE_REL_PATH}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Moedict-Asset-Source")).toBe("r2-release");
  });

  it("resolves consistently under repeated concurrent requests (no per-isolate poisoning)", async () => {
    const encodedPath = `/${GUIDE_IMAGE_REL_PATH.split("/").map(encodeURIComponent).join("/")}`;
    const results = await Promise.all(
      Array.from({ length: 20 }, () => fetchFromTaggedServer(encodedPath)),
    );
    for (const res of results) {
      expect(res.status).toBe(200);
      expect(res.headers.get("X-Moedict-Asset-Source")).toBe("r2-release");
    }
  });
});
