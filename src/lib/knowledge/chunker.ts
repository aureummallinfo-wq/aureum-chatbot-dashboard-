import "server-only";

const MAX_CHUNK_CHARS = 1500;
const OVERLAP_CHARS = 200;

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function chunkText(text: string): Array<{ content: string; tokenCount: number }> {
  const cleaned = text.replace(/\r\n/g, "\n").trim();
  if (!cleaned) return [];

  const chunks: Array<{ content: string; tokenCount: number }> = [];
  let start = 0;

  while (start < cleaned.length) {
    let end = Math.min(start + MAX_CHUNK_CHARS, cleaned.length);
    if (end < cleaned.length) {
      const window = cleaned.slice(start, end);
      const softStart = MAX_CHUNK_CHARS - 350;
      const paragraph = window.lastIndexOf("\n\n");
      const tail = window.slice(softStart);
      const sentences = [...tail.matchAll(/[.!?؟۔]\s+/g)];
      const lastSentence = sentences.at(-1);
      const sentence = lastSentence?.index === undefined
        ? -1
        : softStart + lastSentence.index + lastSentence[0].length;
      const whitespace = Math.max(window.lastIndexOf(" "), window.lastIndexOf("\n"), window.lastIndexOf("\t"));
      if (paragraph >= softStart) end = start + paragraph + 2;
      else if (sentence >= softStart) end = start + sentence;
      else if (whitespace >= softStart) end = start + whitespace + 1;

      // Never split a surrogate pair (emoji and other supplementary scripts).
      if (/[\uD800-\uDBFF]/.test(cleaned[end - 1])) end--;
    }
    const content = cleaned.slice(start, end).trim();
    if (content) chunks.push({ content, tokenCount: estimateTokens(content) });
    if (end >= cleaned.length) break;

    start = Math.max(start + 1, end - OVERLAP_CHARS);
    if (/[\uDC00-\uDFFF]/.test(cleaned[start])) start--;
  }
  return chunks;
}

export function extractTitle(content: string, fileName: string): string {
  // Try frontmatter title
  const fmMatch = content.match(/^---\s*\n[\s\S]*?title:\s*(.+?)\s*\n[\s\S]*?---/);
  if (fmMatch?.[1]) return fmMatch[1].replace(/^["']|["']$/g, "");

  // Try first heading
  const headingMatch = content.match(/^#{1,3}\s+(.+)$/m);
  if (headingMatch?.[1]) return headingMatch[1].trim();

  // Fall back to filename without extension
  return fileName.replace(/\.[^.]+$/, "").replace(/[-_]/g, " ");
}

export function extractCategory(content: string): string {
  const fmMatch = content.match(/^---\s*\n[\s\S]*?category:\s*(.+?)\s*\n[\s\S]*?---/);
  if (fmMatch?.[1]) return fmMatch[1].replace(/^["']|["']$/g, "").trim();
  return "general";
}
