import "server-only";

const MAX_CHUNK_CHARS = 1500;
const OVERLAP_CHARS = 200;

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function chunkText(text: string): Array<{ content: string; tokenCount: number }> {
  const cleaned = text.replace(/\r\n/g, "\n").trim();
  if (!cleaned) return [];

  // Split by double newlines (paragraphs) or markdown headings
  const sections = cleaned.split(/\n(?=#{1,3}\s)|(?:\n\s*\n)/);
  const chunks: Array<{ content: string; tokenCount: number }> = [];
  let currentChunk = "";

  for (const section of sections) {
    const trimmed = section.trim();
    if (!trimmed) continue;

    if (currentChunk.length + trimmed.length + 1 > MAX_CHUNK_CHARS && currentChunk) {
      chunks.push({ content: currentChunk.trim(), tokenCount: estimateTokens(currentChunk) });
      // Keep overlap from end of previous chunk
      const overlapStart = Math.max(0, currentChunk.length - OVERLAP_CHARS);
      currentChunk = currentChunk.slice(overlapStart).trim() + "\n\n" + trimmed;
    } else {
      currentChunk += (currentChunk ? "\n\n" : "") + trimmed;
    }
  }

  if (currentChunk.trim()) {
    chunks.push({ content: currentChunk.trim(), tokenCount: estimateTokens(currentChunk) });
  }

  // Handle very long chunks by splitting on sentence boundaries
  const result: Array<{ content: string; tokenCount: number }> = [];
  for (const chunk of chunks) {
    if (chunk.content.length <= MAX_CHUNK_CHARS * 1.5) {
      result.push(chunk);
    } else {
      const sentences = chunk.content.split(/(?<=[.!?])\s+/);
      let sub = "";
      for (const sentence of sentences) {
        if (sub.length + sentence.length > MAX_CHUNK_CHARS && sub) {
          result.push({ content: sub.trim(), tokenCount: estimateTokens(sub) });
          sub = sentence;
        } else {
          sub += (sub ? " " : "") + sentence;
        }
      }
      if (sub.trim()) {
        result.push({ content: sub.trim(), tokenCount: estimateTokens(sub) });
      }
    }
  }

  return result;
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
