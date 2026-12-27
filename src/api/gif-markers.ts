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

function isRecord(value: unknown): value is PackedRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function decodeField(
  raw: string,
  field: "f" | "q",
  approvals: readonly GifMarkerApproval[],
): string {
  // Match the entire original citation, but replace in the linked string, not the lookup key.
  const text = raw.replace(/[`~]/g, "");
  const matches = approvals.filter((row) => row.field === field && row.text === text);
  if (!matches.length) return raw;

  // Count every GIF in the unlinked text, as in scripts/build-gif-markers.mjs.
  // A link splitting a filename still occupies its slot but must not be consumed.
  let position = 0;
  return raw.replace(/&[^&;]+;/g, (marker) => {
    const plain = marker.replace(/[`~]/g, "");
    if (!/^&[^&;\s"<>]+\.gif;$/i.test(plain)) return marker;
    const index = position++;
    if (plain !== marker) return marker;
    return matches.find((row) => row.position === index)?.glyph ?? marker;
  });
}

function decodeDefinition(value: unknown, approvals: readonly GifMarkerApproval[]): unknown {
  if (!isRecord(value)) return value;
  const definition = { ...value };
  if (typeof value.f === "string") definition.f = decodeField(value.f, "f", approvals);
  if (Array.isArray(value.q)) {
    definition.q = value.q.map((quote: unknown) =>
      typeof quote === "string" ? decodeField(quote, "q", approvals) : quote,
    );
  }
  return definition;
}

/** Decode a display copy of a packed entry. The resolved lookup key, not optional t, owns it. */
export function decodeGifMarkers(
  entry: PackedRecord,
  { lang, title }: Pick<GifMarkerApproval, "lang" | "title">,
  approvals: readonly GifMarkerApproval[],
): PackedRecord {
  const rows = approvals.filter((row) => row.lang === lang && row.title === title);
  if (!rows.length || !Array.isArray(entry.h)) return entry;

  const h = entry.h.map((item: unknown) => {
    if (!isRecord(item) || !Array.isArray(item.d)) return item;
    const reading = rows.filter((row) => row.reading === item.b);
    if (!reading.length) return item;
    const d = item.d.map((value: unknown) => decodeDefinition(value, reading));
    return { ...item, d };
  });
  return { ...entry, h };
}
