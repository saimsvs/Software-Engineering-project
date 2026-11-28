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
    expect(shown.body.me).toBeNull();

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

  it("FORUM-004 requires a login and a real challenge", async () => {
    expect((await request(app).get(`/api/challenges/${challenge.id}/forum`)).status).toBe(401);
    expect((await openForum(alice.id, "challenge_missing")).status).toBe(404);

    const join = await request(app)
      .post("/api/challenges/challenge_missing/join")
      .set(auth(tokenFor(alice.id)))
      .send({});
    expect(join.status).toBe(404);
  });
});
