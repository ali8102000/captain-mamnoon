export async function runRequestLoader(
  task: () => Promise<void>,
  onError: (error: unknown) => void,
  onFinally: () => void,
): Promise<void> {
  try {
    await task();
  } catch (error) {
    onError(error);
  } finally {
    onFinally();
  }
}
export function isLatestRequestLoad(loadSequence: number, latestSequence: number): boolean {
  return loadSequence === latestSequence;
}

/**
 * Ignore stale request snapshots that would move the same request backwards.
 * A different request ID always replaces the current snapshot.
 */
export function mergeRequestSnapshot<
  T extends { id?: string | null; status?: string | null; provider_id?: unknown },
>(current: T | null, incoming: T | null): T | null {
  if (!incoming) return current;
  if (!current) return incoming;

  if (current.id && incoming.id && current.id !== incoming.id) {
    return incoming;
  }

  const statusRank: Record<string, number> = {
    pending: 0,
    searching: 0,
    accepted: 1,
    in_progress: 2,
    completed: 3,
    cancelled: 3,
  };
  const currentStatus = current.status ?? "";
  const incomingStatus = incoming.status ?? "";
  const currentRank = statusRank[currentStatus];
  const incomingRank = statusRank[incomingStatus];

  if (
    currentStatus === "completed" ||
    currentStatus === "cancelled" ||
    (currentRank !== undefined && incomingRank !== undefined && incomingRank < currentRank)
  ) {
    return current;
  }

  if (currentStatus === "accepted" && incomingStatus === "accepted") {
    return {
      ...current,
      ...incoming,
      provider_id: current.provider_id ?? incoming.provider_id,
    };
  }

  return incoming;
}

export type ProviderReputationSummary = {
  averageStars: number;
  ratingsCount: number;
  completedTrips: number;
};

export function parseProviderReputation(value: unknown): ProviderReputationSummary | null {
  const row = Array.isArray(value) ? value[0] : value;
  if (!row || typeof row !== "object") return null;
  const record = row as Record<string, unknown>;
  const averageStars = Number(record.avg_stars);
  const ratingsCount = Number(record.ratings_count);
  const completedTrips = Number(record.completed_jobs);
  if (!Number.isFinite(averageStars) || !Number.isFinite(ratingsCount) || !Number.isFinite(completedTrips)) return null;
  if (ratingsCount < 1 || averageStars < 0 || averageStars > 5 || completedTrips < 0) return null;
  return { averageStars, ratingsCount, completedTrips };
}
