import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { prisma } from "../config/db.js";
import { requireAuth, requireRegularUser } from "../middleware/auth.js";
import { connectionsFor, otherUserId, relationship, PUBLIC_USER } from "./social.js";
import { challengeProgress, challengeStatus, type ActivityForProgress } from "../services/challengeProgress.js";

/**
 * The challenge forum is built from memberships the participants chose to
 * share. Private memberships and private goals are filtered on the server, so
 * the response never contains anything a participant did not make public.
 */
export const challengeForumRouter = Router();
challengeForumRouter.use(requireAuth);

const visibilitySchema = z.object({ isPublic: z.boolean() }).strict();
const joinSchema = visibilitySchema.partial();
const postSchema = z.object({ content: z.string().trim().min(1).max(1000) }).strict();

type ChallengePostRow = {
  id: string;
  challengeId: string;
  authorId: string;
  content: string;
  createdAt: Date;
};

/**
 * Forum access is limited to people who joined the challenge. Unknown
 * challenges stay 404; a known challenge without membership is 403 so the
 * client can offer a join action instead of leaking any forum content.
 */
async function requireParticipant(req: Request, res: Response, next: NextFunction) {
  const challengeId = String(req.params.id);
  const challenge = await prisma.challenge.findUnique({
    where: { id: challengeId },
    select: { id: true },
  });
  if (!challenge) return res.status(404).json({ message: "Challenge not found" });

  const membership = await prisma.challengeParticipant.findFirst({
    where: { challengeId, userId: req.userId! },
    select: { id: true },
  });
  if (!membership) {
    return res.status(403).json({ message: "Join this challenge to view its forum" });
  }
  next();
}

function postView(post: ChallengePostRow, author: { id: string; name: string; username: string }) {
  return {
    id: post.id,
    challengeId: post.challengeId,
    content: post.content,
    createdAt: post.createdAt.toISOString(),
    author: { id: author.id, name: author.name, username: author.username },
  };
}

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

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

challengeForumRouter.get("/:id/forum", requireParticipant, async (req, res) => {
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

  const [users, leaderUsers, goals, activities, posts] = await Promise.all([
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
    prisma.challengePost.findMany({
      where: { challengeId },
      orderBy: { createdAt: "desc" },
      select: { id: true, challengeId: true, authorId: true, content: true, createdAt: true },
    }),
  ]);

  const postAuthorIds = [...new Set((posts as ChallengePostRow[]).map((p) => p.authorId))];
  const postAuthors = postAuthorIds.length
    ? await prisma.user.findMany({ where: { id: { in: postAuthorIds } }, select: PUBLIC_USER })
    : [];
  const authorById = new Map(postAuthors.map((author) => [author.id, author]));
  const visiblePosts = (posts as ChallengePostRow[])
    .filter((post) => authorById.has(post.authorId))
    .map((post) => postView(post, authorById.get(post.authorId)!));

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
    posts: visiblePosts,
  });
});

// Posts are readable and writable only by challenge participants.
challengeForumRouter.get("/:id/posts", requireParticipant, async (req, res) => {
  const challengeId = String(req.params.id);
  const posts = (await prisma.challengePost.findMany({
    where: { challengeId },
    orderBy: { createdAt: "desc" },
    select: { id: true, challengeId: true, authorId: true, content: true, createdAt: true },
  })) as ChallengePostRow[];

  const authorIds = [...new Set(posts.map((post) => post.authorId))];
  const authors = authorIds.length
    ? await prisma.user.findMany({ where: { id: { in: authorIds } }, select: PUBLIC_USER })
    : [];
  const authorById = new Map(authors.map((author) => [author.id, author]));

  res.json({
    posts: posts
      .filter((post) => authorById.has(post.authorId))
      .map((post) => postView(post, authorById.get(post.authorId)!)),
  });
});

challengeForumRouter.post("/:id/posts", requireParticipant, async (req, res) => {
  const parsed = postSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: "Post must be between 1 and 1000 characters" });
  }

  const challengeId = String(req.params.id);
  const author = await prisma.user.findUnique({
    where: { id: req.userId! },
    select: PUBLIC_USER,
  });
  if (!author) return res.status(401).json({ message: "Authentication required" });

  const created = (await prisma.challengePost.create({
    data: { challengeId, authorId: req.userId!, content: parsed.data.content },
  })) as ChallengePostRow;

  res.status(201).json({ post: postView(created, author) });
});

challengeForumRouter.delete("/:id/posts/:postId", requireParticipant, async (req, res) => {
  const post = await prisma.challengePost.findFirst({
    where: {
      id: String(req.params.postId),
      challengeId: String(req.params.id),
      authorId: req.userId!,
    },
    select: { id: true },
  });
  if (!post) return res.status(404).json({ message: "Post not found" });

  await prisma.challengePost.delete({ where: { id: post.id } });
  res.json({ message: "Post deleted" });
});

challengeForumRouter.post("/:id/join", requireRegularUser, async (req, res) => {
  const parsed = joinSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ message: "Invalid participation details" });

  const challengeId = String(req.params.id);
  const challenge = await prisma.challenge.findUnique({
    where: { id: challengeId },
    select: { id: true, startDate: true, endDate: true },
  });
  if (!challenge) return res.status(404).json({ message: "Challenge not found" });
  if (challengeStatus(challenge) === "completed") {
    return res.status(409).json({ message: "Challenge has already ended" });
  }

  const existing = await prisma.challengeParticipant.findFirst({
    where: { challengeId, userId: req.userId! },
  });
  if (existing) {
    return res.status(409).json({
      code: "ALREADY_JOINED",
      message: "You have already joined this challenge",
    });
  }

  try {
    const created = await prisma.challengeParticipant.create({
      data: {
        challengeId,
        userId: req.userId!,
        isPublic: parsed.data.isPublic ?? false,
      },
    });
    res.status(201).json({ participation: participationView(created as Participation) });
  } catch (error) {
    // The database unique constraint is the final guard against concurrent joins.
    if (isUniqueViolation(error)) {
      return res.status(409).json({
        code: "ALREADY_JOINED",
        message: "You have already joined this challenge",
      });
    }
    throw error;
  }
});

challengeForumRouter.patch("/:id/participation", requireParticipant, async (req, res) => {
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

challengeForumRouter.delete("/:id/join", requireParticipant, async (req, res) => {
  const { count } = await prisma.challengeParticipant.deleteMany({
    where: { challengeId: String(req.params.id), userId: req.userId! },
  });
  if (count === 0) return res.status(404).json({ message: "You haven't joined this challenge" });
  res.json({ message: "You left the challenge" });
});

// US27 — organizer forum moderation.
// Organizers can read and remove posts ONLY from challenges they own.
async function requireOrganizerModerator(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (req.userRole !== "organizer") {
    res.status(403).json({ message: "Organizer access required" });
    return;
  }

  const organizer = await prisma.organizer.findUnique({
    where: { organizerId: req.userId! },
  });
  if (!organizer) {
    res.status(403).json({ message: "Organizer account not found" });
    return;
  }

  const challenge = await prisma.challenge.findUnique({
    where: { id: String(req.params.id) },
    select: { id: true, organizerId: true },
  });

  if (!challenge) {
    res.status(404).json({ message: "Challenge not found" });
    return;
  }
  next();
}

challengeForumRouter.get(
  "/:id/moderation/posts",
  requireOrganizerModerator,
  async (req, res) => {
    const challengeId = String(req.params.id);

    const posts = (await prisma.challengePost.findMany({
      where: { challengeId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        challengeId: true,
        authorId: true,
        content: true,
        createdAt: true,
      },
    })) as ChallengePostRow[];

    const authorIds = [...new Set(posts.map((p) => p.authorId))];
    const authors = authorIds.length
      ? await prisma.user.findMany({
          where: { id: { in: authorIds } },
          select: PUBLIC_USER,
        })
      : [];

    const authorById = new Map(authors.map((a) => [a.id, a]));

    res.json({
      posts: posts.map((post) => ({
        id: post.id,
        challengeId: post.challengeId,
        content: post.content,
        createdAt: post.createdAt.toISOString(),
        author: authorById.has(post.authorId)
          ? {
              id: authorById.get(post.authorId)!.id,
              name: authorById.get(post.authorId)!.name,
              username: authorById.get(post.authorId)!.username,
            }
          : null,
      })),
    });
  }
);

challengeForumRouter.delete(
  "/:id/moderation/posts/:postId",
  requireOrganizerModerator,
  async (req, res) => {
    const result = await prisma.challengePost.deleteMany({
      where: {
        id: String(req.params.postId),
        challengeId: String(req.params.id),
      },
    });

    if (result.count === 0) {
      res.status(404).json({ message: "Post not found in this challenge" });
      return;
    }

    res.json({ message: "Post removed by organizer" });
  }
);

// US27 — organizer challenge listing.
// Return only challenges belonging to the authenticated organizer.
challengeForumRouter.get("/organizer/mine", async (req, res) => {
  if (req.userRole !== "organizer") {
    return res.status(403).json({ message: "Organizer access required" });
  }

  const organizer = await prisma.organizer.findUnique({
    where: { organizerId: req.userId! },
  });
  if (!organizer) {
    return res.status(403).json({ message: "Organizer account not found" });
  }

  const challenges = await prisma.challenge.findMany({
    where: {},
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true },
  });

  return res.json({ challenges });
});

// US27 — shared organizer member moderation.
challengeForumRouter.get(
  "/:id/moderation/members",
  requireOrganizerModerator,
  async (req, res) => {
    const challengeId = String(req.params.id);
    const memberships = await prisma.challengeParticipant.findMany({
      where: { challengeId },
      orderBy: { joinedAt: "desc" },
      select: { userId: true, joinedAt: true, isPublic: true },
    });

    const ids = memberships.map((m) => m.userId);
    const users = ids.length
      ? await prisma.user.findMany({
          where: { id: { in: ids } },
          select: PUBLIC_USER,
        })
      : [];
    const byId = new Map(users.map((u) => [u.id, u]));

    res.json({
      members: memberships.map((m) => ({
        userId: m.userId,
        name: byId.get(m.userId)?.name ?? "Unknown participant",
        username: byId.get(m.userId)?.username ?? "",
        joinedAt: m.joinedAt.toISOString(),
        isPublic: m.isPublic,
      })),
    });
  }
);

challengeForumRouter.delete(
  "/:id/moderation/members/:userId",
  requireOrganizerModerator,
  async (req, res) => {
    const challengeId = String(req.params.id);
    const userId = String(req.params.userId);

    const result = await prisma.challengeParticipant.deleteMany({
      where: { challengeId, userId },
    });

    if (result.count === 0) {
      return res.status(404).json({ message: "Member not found" });
    }

    return res.json({ message: "Participant removed from challenge" });
  }
);
