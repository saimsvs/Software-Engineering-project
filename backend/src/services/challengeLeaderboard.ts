import { prisma } from "../config/db.js";
import {
  activityIdsForChallenge,
  challengeProgress,
  challengeStatus,
  type ActivityForProgress,
  type ChallengeForProgress,
} from "./challengeProgress.js";

/**
 * Challenge leaderboard.
 *
 * Who appears:  participants who chose to share their membership (isPublic),
 *               plus YOU — you always see your own row and position, even when
 *               private. Other people never see a private participant.
 * Progress:     while the challenge is upcoming/active it is calculated live
 *               from activity logs, so it always reflects current progress.
 *               Once it ends, everyone's score is saved once (ChallengeResult)
 *               and the leaderboard is read from those saved rows, so later
 *               edits or deletions of old logs can't change the final results.
 * Ranking:      "at least" challenges rank the highest amount first, "at most"
 *               challenges the lowest. Equal scores share a rank (1, 2, 2, 4).
 */

export type LeaderboardChallenge = ChallengeForProgress & { id: string };

type Score = { current: number; percent: number; achieved: boolean };

type Membership = { userId: string; isPublic: boolean };

type PublicUser = { id: string; name: string; username: string };

export type LeaderboardEntry = Score & {
  rank: number;
  userId: string;
  name: string;
  username: string;
  target: number;
  unit: string;
  isMe: boolean;
};

export type Leaderboard = {
  status: "upcoming" | "active" | "completed";
  /** True once results are frozen (the challenge has ended). */
  final: boolean;
  finalizedAt: string | null;
  direction: "at_least" | "at_most";
  target: number;
  unit: string;
  entries: LeaderboardEntry[];
  /** Your own position, or null if you haven't joined. */
  me: (LeaderboardEntry & { isPublic: boolean; outOf: number }) | null;
  /** How many participants keep their spot private (count only, never who). */
  privateCount: number;
};

/** Live scores for the given users, calculated from their activity logs. */
async function liveScores(challenge: LeaderboardChallenge, userIds: string[]) {
  const scores = new Map<string, Score>();
  if (userIds.length === 0) return scores;

  const activityIds = activityIdsForChallenge(challenge);
  const logs =
    activityIds.length > 0
      ? ((await prisma.activityLog.findMany({
          where: {
            userId: { in: userIds },
            activityId: { in: activityIds },
            createdAt: { gte: challenge.startDate, lte: challenge.endDate },
          },
          select: { userId: true, activityId: true, unit: true, distance: true, createdAt: true },
        })) as (ActivityForProgress & { userId: string })[])
      : [];

  const logsByUser = new Map<string, ActivityForProgress[]>();
  for (const log of logs) {
    const list = logsByUser.get(log.userId) ?? [];
    list.push(log);
    logsByUser.set(log.userId, list);
  }
  for (const userId of userIds) {
    const { current, percent, achieved } = challengeProgress(challenge, logsByUser.get(userId) ?? []);
    scores.set(userId, { current, percent, achieved });
  }
  return scores;
}

/**
 * Final scores for an ended challenge. The first request after the end date
 * saves every participant's score; later requests just read them back.
 * `skipDuplicates` + the unique (challengeId, userId) index make two
 * simultaneous first requests safe.
 */
async function finalScores(challenge: LeaderboardChallenge, memberUserIds: string[]) {
  const saved = await prisma.challengeResult.findMany({ where: { challengeId: challenge.id } });
  const savedIds = new Set(saved.map((r) => r.userId));
  const missing = memberUserIds.filter((id) => !savedIds.has(id));

  if (missing.length > 0) {
    const computed = await liveScores(challenge, missing);
    await prisma.challengeResult.createMany({
      data: missing.map((userId) => ({ challengeId: challenge.id, userId, ...computed.get(userId)! })),
      skipDuplicates: true,
    });
  }

  const rows =
    missing.length > 0
      ? await prisma.challengeResult.findMany({ where: { challengeId: challenge.id } })
      : saved;
  const scores = new Map<string, Score>();
  let finalizedAt: Date | null = null;
  for (const row of rows) {
    scores.set(row.userId, { current: row.current, percent: row.percent, achieved: row.achieved });
    if (!finalizedAt || row.finalizedAt < finalizedAt) finalizedAt = row.finalizedAt;
  }
  return { scores, finalizedAt };
}

/**
 * One user's final score in an ended challenge, for the Home list. Freezes
 * every participant's score on first use, so Home and the leaderboard always
 * show the same saved result.
 */
export async function finalScoreFor(challenge: LeaderboardChallenge, userId: string) {
  const members = await prisma.challengeParticipant.findMany({
    where: { challengeId: challenge.id },
    select: { userId: true },
  });
  const { scores } = await finalScores(challenge, members.map((m) => m.userId));
  return scores.get(userId) ?? null;
}

/** Sort best-first and give equal scores the same rank (1, 2, 2, 4). */
function rank<T extends { current: number; name: string }>(rows: T[], direction: "at_least" | "at_most") {
  const better = (a: T, b: T) => (direction === "at_most" ? a.current - b.current : b.current - a.current);
  const sorted = [...rows].sort((a, b) => better(a, b) || a.name.localeCompare(b.name));
  let previous: T | null = null;
  let previousRank = 0;
  return sorted.map((row, index) => {
    const r = previous && previous.current === row.current ? previousRank : index + 1;
    previous = row;
    previousRank = r;
    return { ...row, rank: r };
  });
}

export async function buildLeaderboard(
  challenge: LeaderboardChallenge,
  viewerId: string
): Promise<Leaderboard> {
  const status = challengeStatus(challenge);
  const direction = challenge.targetDirection === "at_most" ? "at_most" : "at_least";

  const memberships = (await prisma.challengeParticipant.findMany({
    where: { challengeId: challenge.id },
    select: { userId: true, isPublic: true },
  })) as Membership[];
  const mine = memberships.find((m) => m.userId === viewerId) ?? null;
  // Private participants are filtered out here, before names are even loaded.
  const shown = memberships.filter((m) => m.isPublic || m.userId === viewerId);
  const shownIds = shown.map((m) => m.userId);

  let scores: Map<string, Score>;
  let finalizedAt: Date | null = null;
  if (status === "completed") {
    ({ scores, finalizedAt } = await finalScores(challenge, memberships.map((m) => m.userId)));
  } else {
    scores = await liveScores(challenge, shownIds);
  }

  const users = (
    shownIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: shownIds } },
          select: { id: true, name: true, username: true },
        })
      : []
  ) as PublicUser[];

  const entries = rank(
    users.map((user) => ({
      userId: user.id,
      name: user.name,
      username: user.username,
      target: challenge.targetValue,
      unit: challenge.targetUnit,
      isMe: user.id === viewerId,
      ...(scores.get(user.id) ?? { current: 0, percent: 0, achieved: direction === "at_most" }),
    })),
    direction
  );

  const myEntry = entries.find((e) => e.isMe);
  return {
    status,
    final: status === "completed",
    finalizedAt: finalizedAt ? finalizedAt.toISOString() : null,
    direction,
    target: challenge.targetValue,
    unit: challenge.targetUnit,
    entries,
    me: mine && myEntry ? { ...myEntry, isPublic: mine.isPublic, outOf: entries.length } : null,
    privateCount: memberships.filter((m) => !m.isPublic && m.userId !== viewerId).length,
  };
}
