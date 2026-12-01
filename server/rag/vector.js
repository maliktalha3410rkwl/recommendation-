export function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function topKByCosine(queryEmbedding, items, k = 8, scoreKey = 'embedding') {
  const scored = items.map((item) => ({
    item,
    score: cosineSimilarity(queryEmbedding, item[scoreKey]),
  }));
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, k);
}
