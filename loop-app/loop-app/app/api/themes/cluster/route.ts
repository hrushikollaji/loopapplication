import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAccess } from "@/lib/rbac";
import { getEmbeddings, cosineSimilarity, centroid } from "@/lib/embeddings";
import { generateThemeLabel } from "@/lib/claude";

const BodySchema = z.object({
  workspaceId: z.string().cuid(),
  // Cap how much a single run touches, so cost/latency stay predictable.
  embedBatchSize: z.number().int().min(1).max(200).default(100),
  similarityThreshold: z.number().min(0).max(1).default(0.78),
});

/**
 * POST /api/themes/cluster
 *
 * 1. Embeds any feedback in this workspace that doesn't have an Embedding row yet
 *    (batched via Voyage AI — see lib/embeddings.ts).
 * 2. Greedily clusters ALL embedded feedback by cosine similarity against running
 *    cluster centroids (single-pass, threshold-based — simple and fully explainable;
 *    swap for k-means/HDBSCAN if you outgrow this at scale).
 * 3. Names each cluster with Claude from a sample of its quotes, upserts a Theme,
 *    and links every member via FeedbackTheme with its similarity-to-centroid as relevance.
 *
 * Safe to re-run: existing Theme names are matched and reused rather than duplicated,
 * and FeedbackTheme links are upserted.
 */
export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const { workspaceId, embedBatchSize, similarityThreshold } = parsed.data;
  const access = await requireWorkspaceAccess(workspaceId, "ANALYST");
  if ("error" in access) return access.error;

  // --- Step 1: embed anything missing ---
  const unembedded = await prisma.feedback.findMany({
    where: { workspaceId, embedding: null },
    select: { id: true, content: true },
    take: embedBatchSize,
  });

  if (unembedded.length > 0) {
    const vectors = await getEmbeddings(unembedded.map((f) => f.content));
    await prisma.$transaction(
      unembedded.map((f, i) =>
        prisma.embedding.create({ data: { feedbackId: f.id, vector: vectors[i] } })
      )
    );
  }

  // --- Step 2: load all embedded feedback for this workspace and cluster ---
  const embedded = await prisma.feedback.findMany({
    where: { workspaceId, embedding: { isNot: null } },
    select: { id: true, content: true, embedding: { select: { vector: true } } },
  });

  if (embedded.length === 0) {
    return NextResponse.json({ clustersCreated: 0, itemsLinked: 0, embedded: unembedded.length });
  }

  type Cluster = { memberIds: string[]; vectors: number[][]; centroid: number[] };
  const clusters: Cluster[] = [];

  for (const item of embedded) {
    const vector = item.embedding!.vector;
    let bestClusterIdx = -1;
    let bestScore = 0;

    clusters.forEach((c, idx) => {
      const score = cosineSimilarity(vector, c.centroid);
      if (score > bestScore) {
        bestScore = score;
        bestClusterIdx = idx;
      }
    });

    if (bestClusterIdx >= 0 && bestScore >= similarityThreshold) {
      const c = clusters[bestClusterIdx];
      c.memberIds.push(item.id);
      c.vectors.push(vector);
      c.centroid = centroid(c.vectors);
    } else {
      clusters.push({ memberIds: [item.id], vectors: [vector], centroid: vector });
    }
  }

  // Only keep clusters with 2+ members as real themes — singletons stay unclustered
  // rather than creating noise theme-of-one rows.
  const meaningfulClusters = clusters.filter((c) => c.memberIds.length >= 2);

  let clustersCreated = 0;
  let itemsLinked = 0;

  for (const cluster of meaningfulClusters) {
    const sampleContents = cluster.memberIds
      .slice(0, 5)
      .map((id) => embedded.find((e) => e.id === id)!.content);

    const label = await generateThemeLabel(sampleContents);

    const theme = await prisma.theme.upsert({
      where: { workspaceId_name: { workspaceId, name: label.name } },
      update: { description: label.description },
      create: { workspaceId, name: label.name, description: label.description },
    });
    clustersCreated++;

    await Promise.all(
      cluster.memberIds.map(async (feedbackId, i) => {
        const relevance = cosineSimilarity(cluster.vectors[i], cluster.centroid);
        await prisma.feedbackTheme.upsert({
          where: { feedbackId_themeId: { feedbackId, themeId: theme.id } },
          update: { relevance },
          create: { feedbackId, themeId: theme.id, relevance },
        });
        itemsLinked++;
      })
    );
  }

  return NextResponse.json({
    embedded: unembedded.length,
    totalEmbeddedInWorkspace: embedded.length,
    clustersCreated,
    itemsLinked,
    singletons: clusters.length - meaningfulClusters.length,
  });
}
