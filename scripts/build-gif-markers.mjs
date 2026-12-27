import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
        !/^https:\/\/dict\.variants\.moe\.edu\.tw\/\S+$/.test(row.source)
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

export function generateGifMarkers(
  inventory = readJson("data/sources/gif-markers.json"),
  approvals = readJson("data/sources/gif-approvals.json"),
  loadEntry = readEntry,
) {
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const output = generateGifMarkers();
  const dir = join(root, "src/generated");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "gif-markers.json"), output);
}
