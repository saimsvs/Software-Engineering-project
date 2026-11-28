import { ACTIVITY_UNITS } from "../data/activities.js";

export type ChallengeStatus = "upcoming" | "active" | "completed";

export type ChallengeForProgress = {
  startDate: Date;
  endDate: Date;
  targetValue: number;
  targetUnit: string;
  targetDirection?: string | null;
  activityRules: unknown;
};

export type ActivityForProgress = {
  activityId: string;
  unit: string;
  distance: number;
  createdAt: Date;
};

/** Activity ids selected by a challenge's rules. */
export function activityIdsForChallenge(challenge: { activityRules: unknown }): string[] {
  const rules = challenge.activityRules as { activityIds?: unknown } | null;
  if (!Array.isArray(rules?.activityIds)) return [];
  return rules.activityIds.filter((id): id is string => typeof id === "string");
}

export function challengeStatus(
  challenge: Pick<ChallengeForProgress, "startDate" | "endDate">,
  now = new Date()
): ChallengeStatus {
  if (now < challenge.startDate) return "upcoming";
  if (now >= challenge.endDate) return "completed";
  return "active";
}

/**
 * Challenge rules select activity ids. The target unit decides how those
 * activities are counted: plain tallies, distinct days, or a quantity summed
 * from each log's `distance` when its unit matches the challenge target.
 */
export function challengeProgress(
  challenge: ChallengeForProgress,
  activities: ActivityForProgress[]
) {
  const rules = challenge.activityRules as { activityIds?: unknown } | null;
  const activityIds = Array.isArray(rules?.activityIds)
    ? rules.activityIds.filter((id): id is string => typeof id === "string")
    : [];
  const allowed = new Set(activityIds);
  const relevant = activities.filter(
    (activity) =>
      allowed.has(activity.activityId) &&
      activity.createdAt >= challenge.startDate &&
      activity.createdAt <= challenge.endDate
  );

  const targetUnit = challenge.targetUnit;
  let current: number;
  if (targetUnit === "activities") {
    current = relevant.length;
  } else if (targetUnit === "days") {
    current = new Set(
      relevant.map((activity) => activity.createdAt.toISOString().slice(0, 10))
    ).size;
  } else {
    current = relevant
      .filter((activity) => activity.unit === targetUnit || ACTIVITY_UNITS[activity.activityId] === targetUnit)
      .reduce((sum, activity) => sum + (Number.isFinite(activity.distance) ? activity.distance : 0), 0);
  }

  const rounded = Math.round(current * 100) / 100;
  const rawPercent =
    challenge.targetValue > 0 ? (rounded / challenge.targetValue) * 100 : 0;
  const percent = Math.max(0, Math.min(100, Math.round(rawPercent)));

  return {
    current: rounded,
    target: challenge.targetValue,
    unit: targetUnit,
    direction: challenge.targetDirection ?? "at_least",
    percent,
    // For "at most" challenges, staying under the target is success.
    achieved: challenge.targetDirection === "at_most" ? rounded <= challenge.targetValue : rounded >= challenge.targetValue,
    status: challengeStatus(challenge),
  };
}
