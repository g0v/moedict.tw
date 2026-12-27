import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = join(import.meta.dirname, "..");
const gifToken = /&[^&;\s"<>]+\.gif;/gi;

function readJson(path) {
  return JSON.parse(readFileSync(join(root, path), "utf8"));
}

function readEntry(lang, title) {
  // Both bucket sizes divide 1024, so this also gives the low surrogate's offset.
  const bucket = title.codePointAt(0) % (lang === "a" ? 1024 : 128);
  return readJson(`data/dictionary/p${lang}ck/${bucket}.txt`)[escape(title)];
}

function validLocation(value) {
  return (
    ["a", "t", "h", "c"].includes(value?.lang) &&
    typeof value.title === "string" &&
    value.title.trim() !== "" &&
    (value.field === "q" || value.field === "f")
  );
}

function indexInventory(inventory) {
  if (inventory?.version !== 1 || !Array.isArray(inventory.markers)) {
    throw new TypeError("Invalid GIF inventory");
  }
  const markers = new Map();
  for (const row of inventory.markers) {
    const marker = row?.marker;
    if (
      typeof marker !== "string" ||
      marker.match(gifToken)?.[0] !== marker ||
      !Array.isArray(row.occurrences) ||
      !row.occurrences.length ||
      !row.occurrences.every(validLocation)
    ) {
      throw new TypeError(`Invalid GIF inventory row: ${marker}`);
    }
    if (markers.has(marker)) throw new TypeError(`Duplicate GIF marker: ${marker}`);
    if (row.status === "verified") {
      if (
        typeof row.glyph !== "string" ||
        !/^\p{Unified_Ideograph}$/u.test(row.glyph) ||
        typeof row.source !== "string" ||
        !/^https:\/\/dict\.(variants|revised)\.moe\.edu\.tw\/\S+$/.test(row.source)
      ) {
        throw new TypeError(`Invalid glyph or evidence: ${marker}`);
      }
    } else if (row.status !== "unresolved" || row.glyph !== undefined || row.source !== undefined) {
      throw new TypeError(`Invalid GIF status or unresolved evidence: ${marker}`);
    }
    markers.set(marker, row);
  }
  return markers;
}

function checkPack(approval, entry, expectedCount) {
  const { marker, title, reading, field, text } = approval;
  if (
    typeof entry?.t !== "string" ||
    entry.t.replace(/[`~]/g, "") !== title ||
    !Array.isArray(entry.h)
  ) {
    throw new TypeError(`Missing GIF entry: ${title}`);
  }
  let count = 0;
  let matches = 0;
  for (const { b, d } of entry.h) {
    if (!Array.isArray(d)) throw new TypeError(`Malformed GIF definitions: ${title}`);
    for (const definition of d) {
      const value = definition[field];
      if (value === undefined) continue;
      const strings = field === "q" ? value : [value];
      if (!Array.isArray(strings) || !strings.every((item) => typeof item === "string")) {
        throw new TypeError(`Malformed GIF field: ${title}/${field}`);
      }
      for (const raw of strings) {
        const plain = raw.replace(/[`~]/g, "");
        if (!isDeepStrictEqual(raw.match(gifToken), plain.match(gifToken))) {
          throw new TypeError(`Link splits a GIF marker: ${title}`);
        }
        count += (plain.match(gifToken) ?? []).filter((token) => token === marker).length;
        if (b === reading && plain === text) matches++;
      }
    }
  }
  // Identical strings under one reading cannot be distinguished by the runtime key.
  if (matches !== 1 || count !== expectedCount) {
    throw new TypeError(`Stale or ambiguous GIF context: ${title}/${reading}/${field} ${marker}`);
  }
}

function compareContexts(left, right) {
  for (const key of ["lang", "title", "reading", "field", "text", "position"]) {
    if (left[key] !== right[key]) return left[key] < right[key] ? -1 : 1;
  }
  return 0;
}

export function generateGifMarkers(inventory, approvals, loadEntry = readEntry) {
  const markers = indexInventory(inventory);
  if (!Array.isArray(approvals)) throw new TypeError("Invalid GIF approvals");
  const rows = [];
  for (const approval of approvals) {
    if (
      !validLocation(approval) ||
      typeof approval.reading !== "string" ||
      !approval.reading.trim() ||
      typeof approval.text !== "string" ||
      !Number.isSafeInteger(approval.position) ||
      approval.position < 0
    ) {
      throw new TypeError("Invalid GIF approval context");
    }
    const { marker, lang, title, reading, field, text, position } = approval;
    const row = markers.get(marker);
    if (
      row?.status !== "verified" ||
      row.glyph !== approval.glyph ||
      row.source !== approval.source
    ) {
      throw new TypeError(`Missing, unverified or stale GIF evidence: ${marker}`);
    }
    const occurrences = row.occurrences.filter(
      (item) => item.lang === lang && item.title === title && item.field === field,
    );
    if (!occurrences.length) {
      throw new TypeError(`Missing GIF occurrence: ${title}/${field} ${marker}`);
    }
    // Positions count every GIF in this original field string, even unresolved ones.
    if (text.match(gifToken)?.[position] !== marker) {
      throw new RangeError(`Invalid GIF position: ${title}/${field} #${position} ${marker}`);
    }
    checkPack(approval, loadEntry(lang, title), occurrences.length);
    rows.push({ lang, title, reading, field, text, position, glyph: row.glyph });
  }

  for (const { marker, status } of markers.values()) {
    if (status === "verified" && !approvals.some((item) => item.marker === marker)) {
      throw new TypeError(`Missing GIF approval: ${marker}`);
    }
  }
  rows.sort(compareContexts);
  for (const [index, row] of rows.entries()) {
    if (index && compareContexts(row, rows[index - 1]) === 0) {
      throw new TypeError(`Duplicate GIF approval: ${row.title}/${row.field} #${row.position}`);
    }
  }
  return JSON.stringify(rows, null, 2) + "\n";
}

// The older inventory identifies source occurrences, not substitute spellings.
// The reviewed semantic sidecar binds each occurrence to the Ministry's original GIF.
export function buildGifLookup(
  semantics = readJson("data/sources/gif-semantics.json"),
  inventory = readJson("data/sources/gif-markers.json"),
) {
  const catalog = indexInventory(inventory);
  if (semantics.version !== 1 || semantics.markers.length !== catalog.size) {
    throw new TypeError("Incomplete GIF semantics");
  }
  const images = [];
  const approvals = [];
  function verifiedRow({ marker, text, variantIds, source, sha256, image, occurrences }) {
    const row = catalog.get(marker);
    const locations = occurrences.map(({ lang, title, field }) => ({ lang, title, field }));
    if (
      !row ||
      !isDeepStrictEqual(locations, row.occurrences) ||
      (row.glyph && row.glyph !== text)
    ) {
      throw new TypeError(`GIF inventory mismatch: ${marker}`);
    }
    const bytes = Buffer.from(image.slice("data:image/gif;base64,".length), "base64");
    if (
      !/^&[0-9a-f]+_\.gif;$/.test(marker) ||
      source !== `https://dict.revised.moe.edu.tw/char/${marker.slice(1, -1)}` ||
      image !== `data:image/gif;base64,${bytes.toString("base64")}` ||
      !/^GIF8[79]a$/.test(bytes.toString("ascii", 0, 6)) ||
      bytes.readUInt16LE(6) !== 20 ||
      bytes.readUInt16LE(8) !== 20 ||
      createHash("sha256").update(bytes).digest("hex") !== sha256 ||
      !Array.isArray(variantIds) ||
      !variantIds.every((id) => typeof id === "string" && /^[A-Z]\d{5}(-\d{3})?$/.test(id))
    ) {
      throw new TypeError(`Invalid original GIF or source: ${marker}`);
    }
    images.push({ marker, text, variantIds, source, image });
    for (const anchor of occurrences) approvals.push({ ...anchor, marker, source, glyph: text });
    return { ...row, status: "verified", source, glyph: text };
  }
  const markers = semantics.markers.map(verifiedRow);
  const rows = JSON.parse(generateGifMarkers({ version: 1, markers }, approvals));
  // Keep short ID lists on one line, like the project's JSON formatter.
  return (
    JSON.stringify({ rows, images }, null, 2).replace(
      /"variantIds": \[([^\]]*)\]/g,
      (_, ids) => `"variantIds": [${ids.replace(/\s/g, "").replaceAll(",", ", ")}]`,
    ) + "\n"
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const output = buildGifLookup();
  const dir = join(root, "src/generated");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "gif-markers.json");
  if (!existsSync(file) || readFileSync(file, "utf8") !== output) writeFileSync(file, output);
}
