import { describe, expect, it } from "vitest";
import { challengeProgress } from "../src/services/challengeProgress.js";

const start = new Date("2026-11-01T00:00:00Z");
const end = new Date("2026-12-31T23:59:59Z");

const challenge = {
  startDate: start,
  endDate: end,
  targetValue: 10,
  targetUnit: "km",
  targetDirection: "at_least",
  activityRules: {
    activityIds: ["bus", "train"],
    instructions: "Travel by public transport",
  },
};

function activity(
  activityId: string,
  distance: number,
  createdAt = new Date("2026-11-20T12:00:00Z"),
  unit = "km"
) {
  return { activityId, distance, unit, createdAt };
}

describe("US16 — Track Challenge Progress", () => {
  it("counts qualifying activities", () => {
    const result = challengeProgress(challenge, [
      activity("bus", 3),
      activity("train", 4),
    ]);

    expect(result.current).toBe(7);
    expect(result.percent).toBe(70);
  });

  it("excludes non-qualifying activities", () => {
    const result = challengeProgress(challenge, [
      activity("bus", 3),
      activity("car-petrol", 9),
      activity("electricity", 20, undefined, "kWh"),
    ]);

    expect(result.current).toBe(3);
  });

  it("excludes activities outside the challenge dates", () => {
    const result = challengeProgress(challenge, [
      activity("bus", 3),
      activity("bus", 8, new Date("2026-10-30T12:00:00Z")),
      activity("train", 9, new Date("2027-01-02T12:00:00Z")),
    ]);

    expect(result.current).toBe(3);
  });

  it("recalculates after a qualifying activity is added", () => {
    const logs = [activity("bus", 3)];

    expect(challengeProgress(challenge, logs).current).toBe(3);

    logs.push(activity("train", 4));

    expect(challengeProgress(challenge, logs).current).toBe(7);
  });

  it("recalculates after an activity changes", () => {
    const logs = [activity("bus", 3)];

    expect(challengeProgress(challenge, logs).current).toBe(3);

    logs[0] = activity("bus", 6);

    expect(challengeProgress(challenge, logs).current).toBe(6);
  });

  it("recalculates after an activity is deleted", () => {
    const logs = [activity("bus", 3), activity("train", 4)];

    expect(challengeProgress(challenge, logs).current).toBe(7);

    logs.pop();

    expect(challengeProgress(challenge, logs).current).toBe(3);
  });

  it("counts individual qualifying activity logs", () => {
    const result = challengeProgress(
      { ...challenge, targetUnit: "activities", targetValue: 3 },
      [activity("bus", 3), activity("train", 4), activity("car-petrol", 5)]
    );

    expect(result.current).toBe(2);
  });

  it("counts distinct days instead of number of logs", () => {
    const result = challengeProgress(
      { ...challenge, targetUnit: "days", targetValue: 3 },
      [
        activity("bus", 3, new Date("2026-11-20T08:00:00Z")),
        activity("train", 4, new Date("2026-11-20T16:00:00Z")),
        activity("bus", 2, new Date("2026-11-21T08:00:00Z")),
      ]
    );

    expect(result.current).toBe(2);
  });

  it("marks an at-least target met when sufficient progress is logged", () => {
    const result = challengeProgress(challenge, [
      activity("bus", 6),
      activity("train", 5),
    ]);

    expect(result.current).toBe(11);
    expect(result.percent).toBe(100);
    expect(result.achieved).toBe(true);
  });
});
