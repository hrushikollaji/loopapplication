/**
 * Embeddings via Voyage AI — Anthropic's recommended embedding provider
 * (Claude's own API is text-generation only; it doesn't expose an embeddings endpoint).
 * https://docs.voyageai.com/reference/embeddings-api
 *
 * Swap this file's implementation if you'd rather use OpenAI/Cohere embeddings —
 * everything downstream (clustering, RAG retrieval) only depends on getEmbedding()
 * returning a fixed-length number[].
 */

const VOYAGE_API_URL = "https://api.voyageai.com/v1/embeddings";
const MODEL = "voyage-3-lite"; // fast + cheap; use "voyage-3" for higher quality

export async function getEmbedding(text: string): Promise<number[]> {
  const [vector] = await getEmbeddings([text]);
  return vector;
}

// Batch endpoint — always prefer this over calling getEmbedding() in a loop.
export async function getEmbeddings(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

  const res = await fetch(VOYAGE_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.VOYAGE_API_KEY}`,
    },
    body: JSON.stringify({
      input: texts,
      model: MODEL,
      input_type: "document",
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Voyage embeddings request failed (${res.status}): ${body}`);
  }

  const data = await res.json();
  // Voyage returns items in the same order as input, each with an `embedding` array.
  return data.data.map((d: { embedding: number[] }) => d.embedding);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function centroid(vectors: number[][]): number[] {
  const dim = vectors[0].length;
  const sum = new Array(dim).fill(0);
  for (const v of vectors) {
    for (let i = 0; i < dim; i++) sum[i] += v[i];
  }
  return sum.map((s) => s / vectors.length);
}
