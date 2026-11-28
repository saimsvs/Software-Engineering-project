import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/db.js";
import { requireAuth } from "../middleware/auth.js";
import { connectionsFor, otherUserId, relationship, PUBLIC_USER } from "./social.js";
import { challengeProgress, challengeStatus, type ActivityForProgress } from "../services/challengeProgress.js";
import { activityIdsForChallenge } from "../services/challengeProgress.js";

/**
 * The challenge forum is built from memberships the participants chose to
 * share. Private memberships and private goals are filtered on the server, so
 * the response never contains anything a participant did not make public.
 */
export const challengeForumRouter = Router();
challengeForumRouter.use(requireAuth);

const visibilitySchema = z.object({ isPublic: z.boolean() }).strict();
const joinSchema = visibilitySchema.partial();

type Participation = {
  id: string;
  userId: string;
  challengeId: string;
  joinedAt: Date;
  isPublic: boolean;
};

type SharedGoal = {
  id: string;
  name: string;
  targetValue: number;
  targetUnit: string;
  category: string | null;
  deadline: Date;
};

type GoalWithUser = SharedGoal & { userId: string };

function participationView(p: Participation) {
  return {
    challengeId: p.challengeId,
    userId: p.userId,
    joinedAt: p.joinedAt.toISOString(),
    isPublic: p.isPublic,
  };
}

challengeForumRouter.get("/:id/forum", async (req, res) => {
  const challengeId = String(req.params.id);
  const meId = req.userId!;

  const challenge = await prisma.challenge.findUnique({
    where: { id: challengeId },
    select: {
      id: true,
      name: true,
      description: true,
      targetValue: true,
      targetUnit: true,
      targetDirection: true,
      activityRules: true,
      startDate: true,
      endDate: true,
    },
  });
  if (!challenge) return res.status(404).json({ message: "Challenge not found" });

  const [publicMemberships, mine, connections] = await Promise.all([
    prisma.challengeParticipant.findMany({
      where: { challengeId, isPublic: true, userId: { not: meId } },
      orderBy: { joinedAt: "desc" },
      select: { userId: true, joinedAt: true },
    }),
    prisma.challengeParticipant.findFirst({ where: { challengeId, userId: meId } }),
    connectionsFor(meId),
  ]);

  const participantIds = publicMemberships.map((m) => m.userId);
  const joinedAtById = new Map(publicMemberships.map((m) => [m.userId, m.joinedAt]));

  // The leaderboard includes your own row only if you chose to share it.
  const leaderUserIds = [...participantIds];
  if (mine && (mine as Participation).isPublic) leaderUserIds.push(meId);

  const rules = challenge.activityRules as { activityIds?: unknown } | null;
  const activityIds = Array.isArray(rules?.activityIds)
    ? rules.activityIds.filter((id): id is string => typeof id === "string")
    : [];

  const [users, leaderUsers, goals, activities] = await Promise.all([
    participantIds.length > 0
      ? prisma.user.findMany({ where: { id: { in: participantIds } }, select: PUBLIC_USER })
      : [],
    leaderUserIds.length > 0
      ? prisma.user.findMany({ where: { id: { in: leaderUserIds } }, select: PUBLIC_USER })
      : [],
    participantIds.length > 0
      ? prisma.goal.findMany({
          where: { userId: { in: participantIds }, isPublic: true },
          orderBy: { createdAt: "desc" },
        })
      : [],
    leaderUserIds.length > 0 && activityIds.length > 0
      ? prisma.activityLog.findMany({
          where: { userId: { in: leaderUserIds }, activityId: { in: activityIds } },
          select: { userId: true, activityId: true, unit: true, distance: true, createdAt: true },
        })
      : [],
  ]);

  // A forum row shows only the participant's public goals, capped so one user
  // can't dominate the list. Private goals never reach this map.
  const goalsByUser = new Map<string, SharedGoal[]>();
  for (const goal of goals as GoalWithUser[]) {
    const list = goalsByUser.get(goal.userId) ?? [];
    if (list.length < 5) {
      list.push({
        id: goal.id,
        name: goal.name,
        targetValue: goal.targetValue,
        targetUnit: goal.targetUnit,
        category: goal.category ?? null,
        deadline: goal.deadline,
      });
      goalsByUser.set(goal.userId, list);
    }
  }

  const connectionsByUser = new Map(
    connections.map((connection) => [otherUserId(connection, meId), connection])
  );

  const activitiesByUser = new Map<string, ActivityForProgress[]>();
  for (const activity of activities as (ActivityForProgress & { userId: string })[]) {
    const list = activitiesByUser.get(activity.userId) ?? [];
    list.push(activity);
    activitiesByUser.set(activity.userId, list);
  }

  const leaderboard = leaderUsers
    .map((user) => ({
      userId: user.id,
      name: user.name,
      username: user.username,
      ...challengeProgress(challenge, activitiesByUser.get(user.id) ?? []),
    }))
    .sort((a, b) => b.current - a.current || a.name.localeCompare(b.name))
    .map((entry, index) => ({ ...entry, rank: index + 1 }));

  res.json({
    challenge: {
      ...challenge,
      startDate: challenge.startDate.toISOString(),
      endDate: challenge.endDate.toISOString(),
      status: challengeStatus(challenge),
    },
    me: mine ? participationView(mine as Participation) : null,
    participants: users.map((user) => ({
      id: user.id,
      name: user.name,
      username: user.username,
      joinedAt: (joinedAtById.get(user.id) ?? new Date()).toISOString(),
      goals: goalsByUser.get(user.id) ?? [],
      ...relationship(connectionsByUser.get(user.id), meId),
    })),
    leaderboard,
  });
});

challengeForumRouter.post("/:id/join", async (req, res) => {
  const parsed = joinSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ message: "Invalid participation details" });

  const challengeId = String(req.params.id);
  const challenge = await prisma.challenge.findUnique({
    where: { id: challengeId },
    select: { id: true },
  });
  if (!challenge) return res.status(404).json({ message: "Challenge not found" });

  const existing = await prisma.challengeParticipant.findFirst({
    where: { challengeId, userId: req.userId! },
  });
  if (existing) {
    // Joining twice is harmless; only an explicit request changes visibility.
    const updated = parsed.data.isPublic === undefined
      ? existing
      : await prisma.challengeParticipant.update({
          where: { id: existing.id },
          data: { isPublic: parsed.data.isPublic },
        });
    return res.json({ participation: participationView(updated as Participation) });
  }

  const created = await prisma.challengeParticipant.create({
    data: {
      challengeId,
      userId: req.userId!,
      isPublic: parsed.data.isPublic ?? false,
    },
  });
  res.status(201).json({ participation: participationView(created as Participation) });
});

challengeForumRouter.patch("/:id/participation", async (req, res) => {
  const parsed = visibilitySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "Invalid participation details" });

  const existing = await prisma.challengeParticipant.findFirst({
    where: { challengeId: String(req.params.id), userId: req.userId! },
  });
  if (!existing) return res.status(404).json({ message: "You haven't joined this challenge" });

  const updated = await prisma.challengeParticipant.update({
    where: { id: existing.id },
    data: { isPublic: parsed.data.isPublic },
  });
  res.json({ participation: participationView(updated as Participation) });
});

challengeForumRouter.delete("/:id/join", async (req, res) => {
  const { count } = await prisma.challengeParticipant.deleteMany({
    where: { challengeId: String(req.params.id), userId: req.userId! },
  });
  if (count === 0) return res.status(404).json({ message: "You haven't joined this challenge" });
  res.json({ message: "You left the challenge" });
});
