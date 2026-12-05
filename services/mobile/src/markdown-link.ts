export function validateMarkdownLink(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("This link is not a valid web address.");
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) {
    throw new Error("Only web links without embedded credentials can be opened.");
  }
  return url.toString();
}
