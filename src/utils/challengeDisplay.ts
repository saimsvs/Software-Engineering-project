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

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Nov 27" (or "Nov 27, 2025" when it isn't this year). Falls back to the raw date. */
export function shortDate(value: string, withYear = false): string {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) return day(value);
  const text = `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  return withYear || d.getFullYear() !== new Date().getFullYear() ? `${text}, ${d.getFullYear()}` : text;
}

/** "Nov 27 – Dec 3" */
export function durationText(challenge: ChallengeDisplay): string {
  return `${shortDate(challenge.startDate)} – ${shortDate(challenge.endDate)}`;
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

/** One line on how someone is doing, worded for "at least" vs "at most" targets. */
export function progressLine(
  row: { current: number; target: number; unit: string; achieved: boolean },
  direction: "at_least" | "at_most",
  final = false
): string {
  const gap = `${fmt(Math.abs(row.target - row.current))} ${row.unit}`;
  if (direction === "at_most") {
    if (!row.achieved) return `Over the limit by ${gap}`;
    return final ? "Stayed within the limit" : `${gap} left before the limit`;
  }
  if (row.achieved) return "Target met";
  return final ? `Finished ${gap} short of the target` : `${gap} to go`;
}
