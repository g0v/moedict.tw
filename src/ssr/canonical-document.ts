export function applyDictionaryCanonical(url: string | null): void {
  const current = document.head.querySelector('link[rel="canonical"]');
  if (!url) {
    current?.remove();
    return;
  }
  const link = current ?? document.createElement("link");
  link.setAttribute("rel", "canonical");
  link.setAttribute("href", url);
  if (!current) document.head.append(link);
}
