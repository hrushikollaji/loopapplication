import { describe, it, expect } from "vitest";
import { cosineSimilarity, centroid } from "@/lib/embeddings";

describe("cosineSimilarity", () => {
  it("is 1 for identical vectors", () => {
    expect(cosineSimilarity([1, 2, 3], [1, 2, 3])).toBeCloseTo(1, 6);
  });

  it("is 0 for orthogonal vectors", () => {
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 6);
  });

  it("is -1 for opposite vectors", () => {
    expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1, 6);
  });

  it("returns 0 for a zero vector instead of NaN", () => {
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
  });
});

describe("centroid", () => {
  it("averages a set of vectors dimension-wise", () => {
    expect(centroid([[0, 0], [2, 4], [4, 8]])).toEqual([2, 4]);
  });

  it("returns the same vector when given a single vector", () => {
    expect(centroid([[1, 2, 3]])).toEqual([1, 2, 3]);
  });
});
