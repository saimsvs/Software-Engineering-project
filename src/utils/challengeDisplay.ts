import { ACTIVITIES } from "../data/activities";

export type ChallengeStatus = "upcoming" | "active" | "completed";

/** The fields shared by the challenge list, details and forum responses. */
export type ChallengeDisplay = {
  targetValue: number;
  targetUnit: string;
  targetDirection?: string | null;
  startDate: string;
  endDate: string;
  activityRules?: {
    activityIds?: string[] | null;
    instructions?: string | null;
  } | null;
  status?: ChallengeStatus | null;
};

function fmt(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function day(value: string): string {
  return value ? value.slice(0, 10) : "";
}

export function statusLabel(status?: ChallengeStatus | null): string {
  if (status === "active") return "Active";
  if (status === "completed") return "Completed";
  return "Upcoming";
}

export function targetText(challenge: ChallengeDisplay): string {
  const direction =
    challenge.targetDirection === "at_most" ? "At most" : "At least";
  return `${direction} ${fmt(challenge.targetValue)} ${challenge.targetUnit}`;
}

export function durationText(challenge: ChallengeDisplay): string {
  return `${day(challenge.startDate)} – ${day(challenge.endDate)}`;
}

export function activityLabels(ids?: string[] | null): string[] {
  if (!Array.isArray(ids)) return [];
  return ids.map((id) => ACTIVITIES.find((activity) => activity.id === id)?.name ?? id);
}

/** A short, human-readable rules summary safe to show on a browse card. */
export function rulesText(challenge: ChallengeDisplay): string {
  const instructions = challenge.activityRules?.instructions?.trim();
  const activities = activityLabels(challenge.activityRules?.activityIds).join(", ");
  const parts = [instructions, activities ? `Activities: ${activities}` : ""].filter(Boolean);
  return parts.length > 0 ? parts.join(" • ") : "No special rules listed.";
}
