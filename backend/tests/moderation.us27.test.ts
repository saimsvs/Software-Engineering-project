import jwt from "jsonwebtoken";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { fakePrisma } from "./setup.js";

const app = createApp();

function auth(id: string, role: string) {
  return {
    Authorization: `Bearer ${jwt.sign(
      { userId: id, role },
      env.jwtSecret
    )}`,
  };
}

let owner: any;
let stranger: any;
let user: any;
let challenge: any;
let post: any;

beforeEach(() => {
  fakePrisma.reset();

  owner = fakePrisma.seed.organizer({
    name: "Owner",
    email: "owner@example.com",
    passwordHash: "test",
  });

  stranger = fakePrisma.seed.organizer({
    name: "Other Organizer",
    email: "other@example.com",
    passwordHash: "test",
  });

  user = fakePrisma.seed.user({
    name: "Participant",
    username: "participant",
    email: "participant@example.com",
    passwordHash: "test",
  });

  challenge = fakePrisma.seed.challenge({
    name: "Eco Challenge",
    organizerId: owner.organizerId,
  });

  post = fakePrisma.seed.challengePost({
    challengeId: challenge.id,
    authorId: user.id,
    content: "Test forum post",
  });
});

describe("US27 — Moderate Challenge Forum", () => {
  const url = () => `/api/challenges/${challenge.id}/moderation/posts`;

  it("lets the owning organizer view forum posts", async () => {
    const res = await request(app)
      .get(url())
      .set(auth(owner.organizerId, "organizer"));

    expect(res.status).toBe(200);
    expect(res.body.posts).toHaveLength(1);
    expect(res.body.posts[0].content).toBe("Test forum post");
    expect(res.body.posts[0].author.name).toBe("Participant");
  });

  it("lets the owning organizer remove another user's post", async () => {
    const res = await request(app)
      .delete(`${url()}/${post.id}`)
      .set(auth(owner.organizerId, "organizer"));

    expect(res.status).toBe(200);
    expect(fakePrisma._challengePosts()).toHaveLength(0);
  });


  it("allows another organizer to view posts", async () => {
    const res = await request(app)
      .get(url())
      .set(auth(stranger.organizerId, "organizer"));

    expect(res.status).toBe(200);
    expect(res.body.posts).toHaveLength(1);
  });


  it("allows another organizer to delete posts", async () => {
    const res = await request(app)
      .delete(`${url()}/${post.id}`)
      .set(auth(stranger.organizerId, "organizer"));

    expect(res.status).toBe(200);
    expect(fakePrisma._challengePosts()).toHaveLength(0);
  });

  it("blocks regular users from moderation", async () => {
    const res = await request(app)
      .delete(`${url()}/${post.id}`)
      .set(auth(user.id, "user"));

    expect(res.status).toBe(403);
    expect(fakePrisma._challengePosts()).toHaveLength(1);
  });

  it("does not delete posts belonging to another challenge", async () => {
    const another = fakePrisma.seed.challenge({
      organizerId: owner.organizerId,
    });

    const res = await request(app)
      .delete(
        `/api/challenges/${another.id}/moderation/posts/${post.id}`
      )
      .set(auth(owner.organizerId, "organizer"));

    expect(res.status).toBe(404);
    expect(fakePrisma._challengePosts()).toHaveLength(1);
  });

  it("rejects unauthenticated moderation requests", async () => {
    const res = await request(app).get(url());
    expect(res.status).toBe(401);
  });

  // US27-MEMBERS — membership moderation.
  it("lets any organizer view challenge members", async () => {
    fakePrisma.seed.challengeParticipant({
      challengeId: challenge.id,
      userId: user.id,
      isPublic: false,
    });

    const res = await request(app)
      .get(`/api/challenges/${challenge.id}/moderation/members`)
      .set(auth(stranger.organizerId, "organizer"));

    expect(res.status).toBe(200);
    expect(res.body.members).toHaveLength(1);
    expect(res.body.members[0].userId).toBe(user.id);
  });

  it("lets any organizer remove a challenge member", async () => {
    fakePrisma.seed.challengeParticipant({
      challengeId: challenge.id,
      userId: user.id,
    });

    const res = await request(app)
      .delete(`/api/challenges/${challenge.id}/moderation/members/${user.id}`)
      .set(auth(stranger.organizerId, "organizer"));

    expect(res.status).toBe(200);
    expect(fakePrisma._challengeParticipants()).toHaveLength(0);
    expect(fakePrisma._challengePosts()).toHaveLength(1);
  });

  it("prevents regular users from removing members", async () => {
    fakePrisma.seed.challengeParticipant({
      challengeId: challenge.id,
      userId: user.id,
    });

    const res = await request(app)
      .delete(`/api/challenges/${challenge.id}/moderation/members/${user.id}`)
      .set(auth(user.id, "user"));

    expect(res.status).toBe(403);
    expect(fakePrisma._challengeParticipants()).toHaveLength(1);
  });

});
