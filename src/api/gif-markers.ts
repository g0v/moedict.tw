export type GifMarkerApproval = {
  readonly lang: string;
  readonly title: string;
  readonly reading: string;
  readonly field: string;
  readonly text: string;
  readonly position: number;
  readonly glyph: string;
};

type PackedRecord = Readonly<Record<string, unknown>>;

export interface GifSource {
  readonly marker: string;
  readonly text: string;
  readonly source: string;
  readonly variantIds: readonly string[];
}

export interface GifOccurrence extends GifSource {
  readonly raw: string;
  readonly field: string;
  readonly position: number;
  readonly offset: number;
  readonly quoteIndex?: number;
}

function isRecord(value: unknown): value is PackedRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function decodeField(
  raw: string,
  field: "f" | "q",
  approvals: readonly GifMarkerApproval[],
  record: (marker: string, row: GifMarkerApproval, offset: number) => void,
): string {
  // Match the entire original citation, but replace in the linked string, not the lookup key.
  const text = raw.replace(/[`~]/g, "");
  const matches = approvals.filter((row) => row.field === field && row.text === text);
  if (!matches.length) return raw;

  // Count every GIF in the unlinked text, as in scripts/build-gif-markers.mjs.
  // A link splitting a filename still occupies its slot but must not be consumed.
  let position = 0;
  let delta = 0;
  return raw.replace(/&[^&;]+;/g, (marker, start: number) => {
    const plain = marker.replace(/[`~]/g, "");
    if (!/^&[^&;\s"<>]+\.gif;$/i.test(plain)) return marker;
    const index = position++;
    if (plain !== marker) return marker;
    const row = matches.find((candidate) => candidate.position === index);
    if (!row) return marker;
    record(marker, row, raw.slice(0, start).replace(/[`~]/g, "").length + delta);
    delta += row.glyph.length - marker.length;
    return row.glyph;
  });
}

function decodeDefinition(
  value: unknown,
  approvals: readonly GifMarkerApproval[],
  sources: readonly GifSource[],
): unknown {
  if (!isRecord(value)) return value;
  const definition = { ...value };
  const occurrences: GifOccurrence[] = [];
  function record(quoteIndex?: number) {
    return (marker: string, row: GifMarkerApproval, offset: number) => {
      const source = sources.find((item) => item.marker === marker);
      if (!source) return;
      occurrences.push({
        marker,
        text: source.text,
        source: source.source,
        variantIds: source.variantIds,
        raw: row.text,
        field: row.field,
        position: row.position,
        offset,
        quoteIndex,
      });
    };
  }
  if (typeof value.f === "string") definition.f = decodeField(value.f, "f", approvals, record());
  if (Array.isArray(value.q)) {
    definition.q = value.q.map((quote: unknown, index) =>
      typeof quote === "string" ? decodeField(quote, "q", approvals, record(index)) : quote,
    );
  }
  if (occurrences.length) definition.gifMarkers = occurrences;
  return definition;
}

/** Decode a display copy of a packed entry. The resolved lookup key, not optional t, owns it. */
export function decodeGifMarkers(
  entry: PackedRecord,
  { lang, title }: Pick<GifMarkerApproval, "lang" | "title">,
  approvals: readonly GifMarkerApproval[],
  sources: readonly GifSource[] = [],
): PackedRecord {
  const rows = approvals.filter((row) => row.lang === lang && row.title === title);
  if (!rows.length || !Array.isArray(entry.h)) return entry;

  const h = entry.h.map((item: unknown) => {
    if (!isRecord(item) || !Array.isArray(item.d)) return item;
    const reading = rows.filter((row) => row.reading === item.b);
    if (!reading.length) return item;
    const d = item.d.map((value: unknown) => decodeDefinition(value, reading, sources));
    return { ...item, d };
  });
  return { ...entry, h };
}
