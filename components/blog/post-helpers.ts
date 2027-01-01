export function isDistinctExcerpt(excerpt: string | undefined, content: string): boolean {
  const cleanExcerpt = excerpt?.trim();
  if (!cleanExcerpt) return false;
  const snippet = cleanExcerpt.replace(/\s+/g, "").slice(0, 28);
  const openingBody = content
    .replace(/[#>*`[\]()_-]/g, "")
    .replace(/\s+/g, "")
    .slice(0, 240);
  return !openingBody.includes(snippet);
}
