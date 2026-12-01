import jwt from "jsonwebtoken";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { fakePrisma } from "./setup.js";

const app = createApp();
const DAY = 86400000;
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600000);

const tokenFor = (userId: string) => jwt.sign({ userId, role: "user" }, env.jwtSecret);

function seedUser(name: string, username: string) {
  return fakePrisma.seed.user({
    name,
    username,
    email: `${username}@example.com`,
    passwordHash: "irrelevant",
    emailVerified: true,
  });
}

function cycle(userId: string, km: number, createdAt = hoursAgo(1)) {
  return fakePrisma.seed.activity({
    userId,
    activityId: "cycle",
    unit: "km",
    distance: km,
    category: "Transport",
    emission: 0,
    createdAt,
  });
}

const join = (challengeId: string, userId: string, isPublic: boolean) =>
  fakePrisma.seed.challengeParticipant({ challengeId, userId, isPublic });

const board = (viewerId: string, challengeId: string) =>
  request(app)
    .get(`/api/challenges/${challengeId}/leaderboard`)
    .set({ Authorization: `Bearer ${tokenFor(viewerId)}` });

let alice: ReturnType<typeof seedUser>;
let bob: ReturnType<typeof seedUser>;
let carol: ReturnType<typeof seedUser>;
let dave: ReturnType<typeof seedUser>;
let challenge: ReturnType<typeof fakePrisma.seed.challenge>;

beforeEach(() => {
  fakePrisma.reset();
  alice = seedUser("Alice Green", "alice");
  bob = seedUser("Bob Brown", "bob");
  carol = seedUser("Carol Blue", "carol");
  dave = seedUser("Dave Gray", "dave");
  challenge = fakePrisma.seed.challenge({
    name: "Cycle 20 km",
    targetValue: 20,
    targetUnit: "km",
    targetDirection: "at_least",
    startDate: new Date(Date.now() - 3 * DAY),
    endDate: new Date(Date.now() + 3 * DAY),
    activityRules: { activityIds: ["cycle"] },
  });
});

describe("LEADERBOARD", () => {
  it("LB-001 participants can view the leaderboard of an active challenge; others can't", async () => {
    join(challenge.id, alice.id, true);
    join(challenge.id, bob.id, true);
    cycle(alice.id, 5);
    cycle(bob.id, 12);

    const res = await board(alice.id, challenge.id);
    expect(res.status).toBe(200);
    expect(res.body.leaderboard).toMatchObject({ status: "active", final: false, target: 20, unit: "km" });
    expect(res.body.leaderboard.entries.map((e: any) => [e.name, e.rank, e.current])).toEqual([
      ["Bob Brown", 1, 12],
      ["Alice Green", 2, 5],
    ]);

    expect((await board(carol.id, challenge.id)).status).toBe(403); // not a participant
    expect((await board(alice.id, "challenge_missing")).status).toBe(404);
    expect((await request(app).get(`/api/challenges/${challenge.id}/leaderboard`)).status).toBe(401);
  });

  it("LB-002 reflects current qualifying progress only", async () => {
    join(challenge.id, alice.id, true);
    cycle(alice.id, 4);
    // Not qualifying: before the start, wrong activity.
    cycle(alice.id, 50, new Date(Date.now() - 10 * DAY));
    fakePrisma.seed.activity({
      userId: alice.id, activityId: "car_petrol", unit: "km", distance: 30,
      category: "Transport", emission: 5, createdAt: hoursAgo(1),
    });

    let me = (await board(alice.id, challenge.id)).body.leaderboard.me;
    expect(me).toMatchObject({ current: 4, percent: 20, achieved: false });

    cycle(alice.id, 16); // new log counts straight away
    me = (await board(alice.id, challenge.id)).body.leaderboard.me;
    expect(me).toMatchObject({ current: 20, percent: 100, achieved: true });
  });

  it("LB-003 you can always find your own position, even when private; others can't see you", async () => {
    join(challenge.id, alice.id, true);
    join(challenge.id, bob.id, true);
    join(challenge.id, carol.id, false);
    cycle(alice.id, 15);
    cycle(bob.id, 3);
    cycle(carol.id, 9);

    const asCarol = (await board(carol.id, challenge.id)).body.leaderboard;
    expect(asCarol.me).toMatchObject({ name: "Carol Blue", rank: 2, outOf: 3, isPublic: false, isMe: true });
    expect(asCarol.entries.filter((e: any) => e.isMe)).toHaveLength(1);

    const asAlice = await board(alice.id, challenge.id);
    expect(asAlice.body.leaderboard.entries.map((e: any) => e.name)).toEqual(["Alice Green", "Bob Brown"]);
    expect(asAlice.body.leaderboard.privateCount).toBe(1);
    expect(asAlice.body.leaderboard.me).toMatchObject({ rank: 1, outOf: 2 });
    expect(JSON.stringify(asAlice.body)).not.toContain("Carol");
    // No emails or other account fields in any row.
    expect(JSON.stringify(asAlice.body)).not.toContain("@example.com");
  });

  it("LB-004 equal scores share a rank, and 'at most' challenges rank the lowest first", async () => {
    join(challenge.id, alice.id, true);
    join(challenge.id, bob.id, true);
    join(challenge.id, carol.id, true);
    cycle(alice.id, 6);
    cycle(bob.id, 6);
    cycle(carol.id, 2);
    const ranks = (await board(carol.id, challenge.id)).body.leaderboard.entries.map((e: any) => [e.name, e.rank]);
    expect(ranks).toEqual([["Alice Green", 1], ["Bob Brown", 1], ["Carol Blue", 3]]);

    const limit = fakePrisma.seed.challenge({
      name: "Drive at most 10 km",
      targetValue: 10,
      targetUnit: "km",
      targetDirection: "at_most",
      startDate: new Date(Date.now() - DAY),
      endDate: new Date(Date.now() + DAY),
      activityRules: { activityIds: ["cycle"] },
    });
    join(limit.id, alice.id, true);
    join(limit.id, bob.id, true);
    // (alice 6, bob 6 already logged) + bob drives more
    cycle(bob.id, 8);
    const lb = (await board(alice.id, limit.id)).body.leaderboard;
    expect(lb.direction).toBe("at_most");
    expect(lb.entries.map((e: any) => [e.name, e.rank, e.achieved])).toEqual([
      ["Alice Green", 1, true],
      ["Bob Brown", 2, false],
    ]);
  });

  it("LB-005 completed challenges keep their finalized results", async () => {
    const ended = fakePrisma.seed.challenge({
      name: "Last week",
      targetValue: 20,
      targetUnit: "km",
      startDate: new Date(Date.now() - 10 * DAY),
      endDate: new Date(Date.now() - 2 * DAY),
      activityRules: { activityIds: ["cycle"] },
    });
    join(ended.id, alice.id, true);
    join(ended.id, bob.id, true);
    join(ended.id, carol.id, false);
    const aliceLog = cycle(alice.id, 18, new Date(Date.now() - 5 * DAY));
    cycle(bob.id, 9, new Date(Date.now() - 5 * DAY));
    cycle(carol.id, 30, new Date(Date.now() - 5 * DAY));

    const first = (await board(alice.id, ended.id)).body.leaderboard;
    expect(first).toMatchObject({ status: "completed", final: true });
    expect(first.finalizedAt).toBeTruthy();
    expect(first.entries.map((e: any) => [e.name, e.rank, e.current])).toEqual([
      ["Alice Green", 1, 18],
      ["Bob Brown", 2, 9],
    ]);
    // Everyone's score is saved, including private participants (never shown).
    expect(fakePrisma._challengeResults()).toHaveLength(3);

    // Changing old logs afterwards does not change the final leaderboard.
    fakePrisma._activities().splice(fakePrisma._activities().findIndex((a) => a.id === aliceLog.id), 1);
    cycle(bob.id, 40, new Date(Date.now() - 4 * DAY));
    const again = (await board(bob.id, ended.id)).body.leaderboard;
    expect(again.entries.map((e: any) => [e.name, e.rank, e.current])).toEqual([
      ["Alice Green", 1, 18],
      ["Bob Brown", 2, 9],
    ]);
    expect(fakePrisma._challengeResults()).toHaveLength(3);

    // Carol (private) still sees her own final position.
    expect((await board(carol.id, ended.id)).body.leaderboard.me).toMatchObject({ rank: 1, current: 30, outOf: 3 });
  });

  it("LB-008 Home shows the same frozen result as the leaderboard, for everyone", async () => {
    const ended = fakePrisma.seed.challenge({
      name: "Frozen",
      targetValue: 20,
      targetUnit: "km",
      startDate: new Date(Date.now() - 10 * DAY),
      endDate: new Date(Date.now() - 2 * DAY),
      activityRules: { activityIds: ["cycle"] },
    });
    join(ended.id, alice.id, true);
    join(ended.id, bob.id, true);
    cycle(alice.id, 18, new Date(Date.now() - 5 * DAY));
    cycle(bob.id, 9, new Date(Date.now() - 5 * DAY));
    const home = async (id: string) =>
      (await request(app).get("/api/challenges/mine").set({ Authorization: `Bearer ${tokenFor(id)}` })).body
        .challenges[0];

    // Opening Home first freezes everyone, not just the person looking.
    expect(await home(alice.id)).toMatchObject({ status: "completed", current: 18, percent: 90 });
    expect(fakePrisma._challengeResults()).toHaveLength(2);

    cycle(alice.id, 50, new Date(Date.now() - 4 * DAY));
    cycle(bob.id, 50, new Date(Date.now() - 4 * DAY));
    expect(await home(alice.id)).toMatchObject({ current: 18, achieved: false });
    expect(await home(bob.id)).toMatchObject({ current: 9, achieved: false });
    const lb = (await board(bob.id, ended.id)).body.leaderboard;
    expect(lb.entries.map((e: any) => e.current)).toEqual([18, 9]);
  });

  it("LB-006 you can't leave once results are final, but can while it runs", async () => {
    const ended = fakePrisma.seed.challenge({
      name: "Ended",
      startDate: new Date(Date.now() - 5 * DAY),
      endDate: new Date(Date.now() - DAY),
    });
    join(ended.id, dave.id, true);
    join(challenge.id, dave.id, true);
    const auth = { Authorization: `Bearer ${tokenFor(dave.id)}` };

    const blocked = await request(app).delete(`/api/challenges/${ended.id}/join`).set(auth);
    expect(blocked.status).toBe(409);
    const allowed = await request(app).delete(`/api/challenges/${challenge.id}/join`).set(auth);
    expect(allowed.status).toBe(200);
  });

  it("LB-007 the forum response includes your standing", async () => {
    join(challenge.id, alice.id, false);
    join(challenge.id, bob.id, true);
    cycle(alice.id, 7);
    const res = await request(app)
      .get(`/api/challenges/${challenge.id}/forum`)
      .set({ Authorization: `Bearer ${tokenFor(alice.id)}` });
    expect(res.status).toBe(200);
    expect(res.body.standings.me).toMatchObject({ rank: 1, current: 7, isPublic: false });
    expect(res.body.leaderboard.map((e: any) => e.name)).toEqual(["Alice Green", "Bob Brown"]);
  });
});
