import jwt from "jsonwebtoken";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { fakePrisma } from "./setup.js";

const app = createApp();
const future = new Date(Date.now() + 7 * 86400000);

function tokenFor(userId: string): string {
  return jwt.sign({ userId, role: "user" }, env.jwtSecret);
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

function seedUser(name: string, username: string) {
  return fakePrisma.seed.user({
    name,
    username,
    email: `${username}@example.com`,
    passwordHash: "irrelevant-for-forum-tests",
    emailVerified: true,
  });
}

function openForum(viewerId: string, challengeId: string) {
  return request(app)
    .get(`/api/challenges/${challengeId}/forum`)
    .set(auth(tokenFor(viewerId)));
}

let alice: ReturnType<typeof seedUser>;
let bob: ReturnType<typeof seedUser>;
let carol: ReturnType<typeof seedUser>;
let challenge: ReturnType<typeof fakePrisma.seed.challenge>;

beforeEach(() => {
  fakePrisma.reset();
  alice = seedUser("Alice Green", "alice");
  bob = seedUser("Bob Brown", "bob");
  carol = seedUser("Carol Blue", "carol");
  challenge = fakePrisma.seed.challenge({ name: "Bike more", organizerId: "org_1" });
});

describe("JOIN challenges", () => {
  const joinAs = (userId: string, challengeId: string, body: unknown = {}) =>
    request(app)
      .post(`/api/challenges/${challengeId}/join`)
      .set(auth(tokenFor(userId)))
      .send(body);

  it("JOIN-001 joins an active challenge and unlocks its forum", async () => {
    const joined = await joinAs(alice.id, challenge.id);

    expect(joined.status).toBe(201);
    expect(joined.body.participation).toMatchObject({
      challengeId: challenge.id,
      userId: alice.id,
      isPublic: false,
    });
    expect(joined.body.participation.joinedAt).toBeTruthy();

    const memberships = fakePrisma._challengeParticipants();
    expect(memberships).toHaveLength(1);
    expect(memberships[0]).toMatchObject({
      challengeId: challenge.id,
      userId: alice.id,
      isPublic: false,
    });
    expect(memberships[0].joinedAt).toBeInstanceOf(Date);

    const forum = await openForum(alice.id, challenge.id);
    expect(forum.status).toBe(200);
    expect(forum.body.me).toMatchObject({ userId: alice.id, challengeId: challenge.id });
  });

  it("JOIN-002 joins an upcoming challenge", async () => {
    const upcoming = fakePrisma.seed.challenge({
      name: "Next month",
      startDate: future,
      endDate: new Date(Date.now() + 14 * 86400000),
    });

    const joined = await joinAs(bob.id, upcoming.id);

    expect(joined.status).toBe(201);
    expect(joined.body.participation.challengeId).toBe(upcoming.id);
    expect(fakePrisma._challengeParticipants()).toHaveLength(1);
  });

  it("JOIN-003 rejects joining a completed challenge", async () => {
    const completed = fakePrisma.seed.challenge({
      name: "Last month",
      startDate: new Date(Date.now() - 14 * 86400000),
      endDate: new Date(Date.now() - 7 * 86400000),
    });

    const joined = await joinAs(alice.id, completed.id);

    expect(joined.status).toBe(409);
    expect(joined.body.message).toMatch(/ended/i);
    expect(fakePrisma._challengeParticipants()).toHaveLength(0);
    expect((await openForum(alice.id, completed.id)).status).toBe(403);
  });

  it("JOIN-004 cannot join the same challenge twice", async () => {
    const first = await joinAs(alice.id, challenge.id);
    expect(first.status).toBe(201);

    const second = await joinAs(alice.id, challenge.id, { isPublic: true });
    expect(second.status).toBe(409);
    expect(second.body.code).toBe("ALREADY_JOINED");

    const memberships = fakePrisma._challengeParticipants();
    expect(memberships).toHaveLength(1);
    expect(memberships[0].isPublic).toBe(false);
  });

  it("JOIN-005 only regular user accounts can join", async () => {
    const organizer = fakePrisma.seed.organizer({
      name: "Org",
      email: "org@example.com",
      passwordHash: "irrelevant-for-join-tests",
      organizerId: "org_1",
    });
    const organizerToken = jwt.sign(
      { userId: organizer.organizerId, role: "organizer" },
      env.jwtSecret
    );
    const rolelessToken = jwt.sign({ userId: alice.id }, env.jwtSecret);

    const asOrganizer = await request(app)
      .post(`/api/challenges/${challenge.id}/join`)
      .set(auth(organizerToken))
      .send({});
    expect(asOrganizer.status).toBe(403);

    const asRoleless = await request(app)
      .post(`/api/challenges/${challenge.id}/join`)
      .set(auth(rolelessToken))
      .send({});
    expect(asRoleless.status).toBe(403);

    expect(fakePrisma._challengeParticipants()).toHaveLength(0);
  });

  it("JOIN-006 requires login and a real challenge", async () => {
    const anonymous = await request(app)
      .post(`/api/challenges/${challenge.id}/join`)
      .send({});
    expect(anonymous.status).toBe(401);

    const missing = await joinAs(alice.id, "challenge_missing");
    expect(missing.status).toBe(404);
    expect(fakePrisma._challengeParticipants()).toHaveLength(0);
  });
});

describe("FORUM public participants", () => {
  it("FORUM-001 lists only shared memberships and only public goals", async () => {
    fakePrisma.seed.challengeParticipant({ challengeId: challenge.id, userId: bob.id, isPublic: true });
    fakePrisma.seed.challengeParticipant({ challengeId: challenge.id, userId: carol.id, isPublic: false });
    fakePrisma.seed.challengeParticipant({ challengeId: challenge.id, userId: alice.id, isPublic: true });
    fakePrisma.seed.goal({
      userId: bob.id,
      name: "Public bike goal",
      targetValue: 5,
      targetUnit: "activities",
      category: "Transport",
      deadline: future,
      isPublic: true,
    });
    fakePrisma.seed.goal({
      userId: bob.id,
      name: "Secret diet goal",
      targetValue: 2,
      targetUnit: "activities",
      category: "Food",
      deadline: future,
      isPublic: false,
    });

    const res = await openForum(alice.id, challenge.id);

    expect(res.status).toBe(200);
    expect(res.body.challenge).toMatchObject({ id: challenge.id, name: "Bike more" });
    expect(res.body.participants).toHaveLength(1);
    expect(res.body.participants[0]).toMatchObject({
      id: bob.id,
      name: "Bob Brown",
      username: "bob",
      relationship: "none",
    });
    expect(res.body.participants[0].goals.map((g: any) => g.name)).toEqual(["Public bike goal"]);
    const raw = JSON.stringify(res.body);
    expect(raw).not.toContain("Secret diet goal");
    expect(raw).not.toContain("Carol Blue");
    expect(raw).not.toContain("bob@example.com");
    expect(raw).not.toContain("passwordHash");
  });

  it("FORUM-002 joining is private by default until the participant shares it", async () => {
    const joined = await request(app)
      .post(`/api/challenges/${challenge.id}/join`)
      .set(auth(tokenFor(alice.id)))
      .send({});
    expect(joined.status).toBe(201);
    expect(joined.body.participation.isPublic).toBe(false);

    // Bob joined privately too, so he can read the forum without appearing in it.
    fakePrisma.seed.challengeParticipant({ challengeId: challenge.id, userId: bob.id, isPublic: false });
    const hidden = await openForum(bob.id, challenge.id);
    expect(hidden.body.participants).toHaveLength(0);

    const shared = await request(app)
      .patch(`/api/challenges/${challenge.id}/participation`)
      .set(auth(tokenFor(alice.id)))
      .send({ isPublic: true });
    expect(shared.status).toBe(200);
    expect(shared.body.participation.isPublic).toBe(true);

    const shown = await openForum(bob.id, challenge.id);
    expect(shown.body.participants.map((p: any) => p.id)).toEqual([alice.id]);
    expect(shown.body.me).toMatchObject({ userId: bob.id, isPublic: false });

    const invalid = await request(app)
      .patch(`/api/challenges/${challenge.id}/participation`)
      .set(auth(tokenFor(alice.id)))
      .send({ isPublic: "yes" });
    expect(invalid.status).toBe(400);

    const left = await request(app)
      .delete(`/api/challenges/${challenge.id}/join`)
      .set(auth(tokenFor(alice.id)));
    expect(left.status).toBe(200);
    expect((await openForum(bob.id, challenge.id)).body.participants).toHaveLength(0);
  });

  it("FORUM-003 sends a connection request to a participant from the forum", async () => {
    fakePrisma.seed.challengeParticipant({ challengeId: challenge.id, userId: bob.id, isPublic: true });
    fakePrisma.seed.challengeParticipant({ challengeId: challenge.id, userId: alice.id, isPublic: false });

    const requestRes = await request(app)
      .post("/api/connections")
      .set(auth(tokenFor(alice.id)))
      .send({ userId: bob.id });
    expect(requestRes.status).toBe(201);

    const updated = await openForum(alice.id, challenge.id);
    expect(updated.body.participants[0].relationship).toBe("request_sent");
    expect(fakePrisma._connections()[0]).toMatchObject({
      requestedById: alice.id,
      status: "pending",
    });

    const duplicate = await request(app)
      .post("/api/connections")
      .set(auth(tokenFor(alice.id)))
      .send({ userId: bob.id });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.code).toBe("REQUEST_ALREADY_SENT");
  });

  it("FORUM-005 lists every joined challenge with status and computed progress", async () => {
    const running = fakePrisma.seed.challenge({
      name: "Bike more",
      targetValue: 10,
      targetUnit: "km",
      startDate: new Date(Date.now() - 86400000),
      endDate: future,
      activityRules: { activityIds: ["bus"], instructions: "Log bus rides" },
    });
    const ended = fakePrisma.seed.challenge({
      name: "Past challenge",
      targetValue: 2,
      targetUnit: "activities",
      startDate: new Date(Date.now() - 10 * 86400000),
      endDate: new Date(Date.now() - 5 * 86400000),
      activityRules: { activityIds: ["train"], instructions: "Take the train" },
    });
    const hidden = fakePrisma.seed.challenge({ name: "Not joined" });
    fakePrisma.seed.challengeParticipant({ challengeId: running.id, userId: alice.id, isPublic: false });
    fakePrisma.seed.challengeParticipant({ challengeId: ended.id, userId: alice.id, isPublic: true });
    fakePrisma.seed.challengeParticipant({ challengeId: hidden.id, userId: bob.id, isPublic: true });
    fakePrisma.seed.activity({
      userId: alice.id,
      activityId: "bus",
      unit: "km",
      distance: 4,
      category: "Transport",
      emission: 1,
      createdAt: new Date(Date.now() - 3600000),
    });
    // Outside the challenge window — must not count.
    fakePrisma.seed.activity({
      userId: alice.id,
      activityId: "bus",
      unit: "km",
      distance: 100,
      category: "Transport",
      emission: 1,
      createdAt: new Date(Date.now() - 10 * 86400000),
    });

    const res = await request(app)
      .get("/api/challenges/mine")
      .set(auth(tokenFor(alice.id)));
    expect(res.status).toBe(200);
    expect(res.body.challenges).toHaveLength(2);
    const byName = new Map(res.body.challenges.map((c: any) => [c.name, c]));
    expect(byName.get("Bike more")).toMatchObject({
      status: "active",
      current: 4,
      target: 10,
      unit: "km",
      percent: 40,
      achieved: false,
      isPublic: false,
    });
    expect(byName.get("Past challenge")).toMatchObject({ status: "completed", current: 0 });
    expect(JSON.stringify(res.body)).not.toContain("Not joined");
  });

  it("FORUM-006 orders the public leaderboard by progress", async () => {
    challenge = fakePrisma.seed.challenge({
      name: "Cycle challenge",
      targetValue: 5,
      targetUnit: "km",
      startDate: new Date(Date.now() - 7 * 86400000),
      endDate: new Date(Date.now() + 7 * 86400000),
      activityRules: { activityIds: ["cycle"], instructions: "Cycle" },
    });
    fakePrisma.seed.challengeParticipant({ challengeId: challenge.id, userId: alice.id, isPublic: true });
    fakePrisma.seed.challengeParticipant({ challengeId: challenge.id, userId: bob.id, isPublic: true });
    fakePrisma.seed.challengeParticipant({ challengeId: challenge.id, userId: carol.id, isPublic: false });
    fakePrisma.seed.activity({
      userId: alice.id, activityId: "cycle", unit: "km", distance: 2,
      category: "Transport", emission: 1, createdAt: new Date(Date.now() - 3600000),
    });
    fakePrisma.seed.activity({
      userId: bob.id, activityId: "cycle", unit: "km", distance: 7,
      category: "Transport", emission: 1, createdAt: new Date(Date.now() - 3600000),
    });
    fakePrisma.seed.activity({
      userId: carol.id, activityId: "cycle", unit: "km", distance: 99,
      category: "Transport", emission: 1, createdAt: new Date(Date.now() - 3600000),
    });

    const res = await openForum(alice.id, challenge.id);
    expect(res.status).toBe(200);
    expect(res.body.leaderboard.map((r: any) => r.userId)).toEqual([bob.id, alice.id]);
    expect(res.body.leaderboard[0]).toMatchObject({ rank: 1, current: 7 });
    expect(JSON.stringify(res.body)).not.toContain("Carol Blue");
  });

  it("FORUM-004 requires a login, a real challenge and membership", async () => {
    expect((await request(app).get(`/api/challenges/${challenge.id}/forum`)).status).toBe(401);
    expect((await request(app).get("/api/challenges/mine")).status).toBe(401);
    expect((await openForum(alice.id, "challenge_missing")).status).toBe(404);

    // A logged-in non-participant cannot see the forum or its posts.
    expect((await openForum(alice.id, challenge.id)).status).toBe(403);
    expect((await request(app).get(`/api/challenges/${challenge.id}/posts`).set(auth(tokenFor(alice.id)))).status).toBe(403);
    expect((await request(app).post(`/api/challenges/${challenge.id}/posts`).set(auth(tokenFor(alice.id))).send({ content: "hi" })).status).toBe(403);

    const join = await request(app)
      .post("/api/challenges/challenge_missing/join")
      .set(auth(tokenFor(alice.id)))
      .send({});
    expect(join.status).toBe(404);
  });

  it("FORUM-007 shows new posts with author and time to participants", async () => {
    fakePrisma.seed.challengeParticipant({ challengeId: challenge.id, userId: alice.id, isPublic: false });
    fakePrisma.seed.challengeParticipant({ challengeId: challenge.id, userId: bob.id, isPublic: false });

    const created = await request(app)
      .post(`/api/challenges/${challenge.id}/posts`)
      .set(auth(tokenFor(alice.id)))
      .send({ content: "  8 km by bus today  " });
    expect(created.status).toBe(201);
    expect(created.body.post).toMatchObject({
      content: "8 km by bus today",
      author: { id: alice.id, name: "Alice Green", username: "alice" },
    });
    expect(created.body.post.createdAt).toBeTruthy();

    const asBob = await openForum(bob.id, challenge.id);
    expect(asBob.status).toBe(200);
    expect(asBob.body.posts).toHaveLength(1);
    expect(asBob.body.posts[0]).toMatchObject({
      content: "8 km by bus today",
      author: { id: alice.id, name: "Alice Green" },
    });

    const postsOnly = await request(app)
      .get(`/api/challenges/${challenge.id}/posts`)
      .set(auth(tokenFor(bob.id)));
    expect(postsOnly.status).toBe(200);
    expect(postsOnly.body.posts.map((p: any) => p.id)).toEqual([created.body.post.id]);
  });

  it("FORUM-008 lets the author delete their post, and nobody else", async () => {
    fakePrisma.seed.challengeParticipant({ challengeId: challenge.id, userId: alice.id, isPublic: false });
    fakePrisma.seed.challengeParticipant({ challengeId: challenge.id, userId: bob.id, isPublic: false });
    const created = await request(app)
      .post(`/api/challenges/${challenge.id}/posts`)
      .set(auth(tokenFor(alice.id)))
      .send({ content: "Progress update" });

    const otherDelete = await request(app)
      .delete(`/api/challenges/${challenge.id}/posts/${created.body.post.id}`)
      .set(auth(tokenFor(bob.id)));
    expect(otherDelete.status).toBe(404);
    expect(fakePrisma._challengePosts()).toHaveLength(1);

    const ownDelete = await request(app)
      .delete(`/api/challenges/${challenge.id}/posts/${created.body.post.id}`)
      .set(auth(tokenFor(alice.id)));
    expect(ownDelete.status).toBe(200);
    expect(fakePrisma._challengePosts()).toHaveLength(0);
    expect((await request(app).get(`/api/challenges/${challenge.id}/posts`).set(auth(tokenFor(alice.id)))).body.posts).toEqual([]);
  });

  it("FORUM-009 rejects empty, oversized and unauthenticated posts", async () => {
    fakePrisma.seed.challengeParticipant({ challengeId: challenge.id, userId: alice.id, isPublic: false });
    const post = (body: unknown) =>
      request(app).post(`/api/challenges/${challenge.id}/posts`).set(auth(tokenFor(alice.id))).send(body);

    expect((await post({ content: "   " })).status).toBe(400);
    expect((await post({ content: "x".repeat(1001) })).status).toBe(400);
    expect((await post({})).status).toBe(400);
    expect((await request(app).post(`/api/challenges/${challenge.id}/posts`).send({ content: "hi" })).status).toBe(401);
    expect(fakePrisma._challengePosts()).toHaveLength(0);
  });
});
