import { ScreenHeader } from "@/components/screen-header";
import { UI, cardShadow } from "@/constants/ui";
import { apiFetch } from "@/utils/api";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type Challenge = {
  id: string;
  name: string;
  description: string;
  targetValue: number;
  targetUnit: string;
  targetDirection?: string;
  activityRules?: { activityIds?: string[]; instructions?: string };
  status?: "upcoming" | "active" | "completed";
  startDate: string;
  endDate: string;
};

type LeaderboardRow = {
  userId: string;
  name: string;
  username: string;
  rank: number;
  current: number;
  target: number;
  unit: string;
  percent: number;
  achieved: boolean;
};

type SharedGoal = {
  id: string;
  name: string;
  targetValue: number;
  targetUnit: string;
  category: string | null;
  deadline: string;
};

type Relationship = "none" | "connected" | "request_sent" | "request_received";

type Participant = {
  id: string;
  name: string;
  username: string;
  joinedAt: string;
  goals: SharedGoal[];
  relationship: Relationship;
};

type MyParticipation = {
  challengeId: string;
  userId: string;
  joinedAt: string;
  isPublic: boolean;
};

type Forum = {
  challenge: Challenge;
  me: MyParticipation | null;
  participants: Participant[];
  leaderboard: LeaderboardRow[];
};

const RED = "#C62828";

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function initials(name: string): string {
  return name.trim().charAt(0).toUpperCase() || "?";
}

function day(value: string): string {
  return value.slice(0, 10);
}

export default function ChallengeForumScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const challengeId = String(id ?? "");

  const [forum, setForum] = useState<Forum | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!challengeId) return;
    try {
      const res = await apiFetch(`/api/challenges/${encodeURIComponent(challengeId)}/forum`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.message ?? "Couldn't load this forum.");
        setForum(null);
        return;
      }
      const data = await res.json();
      setForum(data);
      setError("");
    } catch {
      setError("Can't reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [challengeId]);

  useEffect(() => {
    load();
  }, [load]);

  async function run(
    key: string,
    action: () => Promise<Response>,
    failMessage: string,
    successMessage?: string
  ) {
    setBusyId(key);
    setError("");
    setNotice("");
    try {
      const res = await action();
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.message ?? failMessage);
        return;
      }
      if (successMessage) setNotice(successMessage);
      await load();
    } catch {
      setError("Can't reach the server. Check your connection and try again.");
    } finally {
      setBusyId(null);
    }
  }

  const join = (isPublic: boolean) =>
    run(
      "join",
      () =>
        apiFetch(`/api/challenges/${challengeId}/join`, {
          method: "POST",
          body: JSON.stringify({ isPublic }),
        }),
      "Couldn't join this challenge.",
      isPublic ? "You joined and are sharing this challenge publicly." : "You joined privately."
    );

  const doLeave = () =>
    run(
      "join",
      () => apiFetch(`/api/challenges/${challengeId}/join`, { method: "DELETE" }),
      "Couldn't leave this challenge.",
      "You left the challenge."
    );

  const leave = () => {
    if (Platform.OS === "web") {
      if (globalThis.confirm?.("Leave this challenge?")) doLeave();
      return;
    }
    Alert.alert(
      "Leave challenge?",
      "Your membership will be removed from the forum and your public profile.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Leave", style: "destructive", onPress: doLeave },
      ]
    );
  };

  const connect = (person: Participant) =>
    run(
      person.id,
      () =>
        apiFetch("/api/connections", {
          method: "POST",
          body: JSON.stringify({ userId: person.id }),
        }),
      `Couldn't send a request to ${person.name}.`,
      `Connection request sent to ${person.name}.`
    );

  const relationshipLabel: Record<Relationship, string> = {
    none: "",
    connected: "Connected",
    request_sent: "Requested",
    request_received: "Wants to connect",
  };

  return (
    <SafeAreaView style={s.safe} edges={["bottom"]}>
      <ScreenHeader title="Challenge details" subtitle={forum?.challenge.name} />
      <ScrollView
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
            tintColor={UI.green}
          />
        }
      >
        {loading && <ActivityIndicator color={UI.green} style={s.loading} />}

        {!!error && !loading && (
          <View style={[s.card, s.errorCard]} accessibilityLiveRegion="polite">
            <Ionicons name="alert-circle-outline" size={20} color={RED} />
            <Text style={s.errorText}>{error}</Text>
          </View>
        )}

        {!!notice && !error && <Text style={s.notice}>{notice}</Text>}

        {forum && !loading && (
          <>
            <Text style={s.sectionTitle}>Challenge details</Text>
            <View style={s.card}>
              <View style={s.challengeTop}>
                <Ionicons name="trophy-outline" size={22} color={UI.green} />
                <Text style={s.challengeName}>{forum.challenge.name}</Text>
              </View>
              <Text style={s.body}>{forum.challenge.description}</Text>
              <View style={s.rowBetween}>
                <Text style={s.muted}>
                  Target: {forum.challenge.targetDirection === "at_most" ? "at most" : "at least"}{" "}
                  {fmt(forum.challenge.targetValue)} {forum.challenge.targetUnit}
                </Text>
                {!!forum.challenge.status && (
                  <View style={s.statusPill}>
                    <Text style={s.statusText}>{forum.challenge.status}</Text>
                  </View>
                )}
              </View>
              <Text style={s.muted}>
                {day(forum.challenge.startDate)} – {day(forum.challenge.endDate)}
              </Text>
              {!!forum.challenge.activityRules?.instructions && (
                <Text style={s.note}>{forum.challenge.activityRules.instructions}</Text>
              )}
            </View>

            <Text style={s.sectionTitle}>Leaderboard</Text>
            {forum.leaderboard.length === 0 ? (
              <View style={s.card}>
                <Text style={s.muted}>
                  No public progress to show yet. Shared participants will appear here.
                </Text>
              </View>
            ) : (
              forum.leaderboard.map((row) => (
                <View key={row.userId} style={[s.card, s.leaderRow]}>
                  <View style={s.rankBox}>
                    <Text style={s.rankText}>{row.rank}</Text>
                  </View>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <View style={s.rowBetween}>
                      <Text style={s.personName} numberOfLines={1}>
                        {row.name}
                      </Text>
                      <Text style={s.progressText}>
                        {fmt(row.current)}/{fmt(row.target)} {row.unit}
                      </Text>
                    </View>
                    <View style={s.progressTrack}>
                      <View
                        style={[
                          s.progressFill,
                          { width: `${Math.min(100, Math.max(0, row.percent))}%` },
                        ]}
                      />
                    </View>
                    <Text style={s.muted}>{row.percent}% complete{row.achieved ? " · Target met" : ""}</Text>
                  </View>
                </View>
              ))
            )}

            <Text style={s.sectionTitle}>Your participation</Text>
            <View style={s.card}>
              {forum.me ? (
                <>
                  <View style={s.rowBetween}>
                    <Text style={s.body}>
                      You're in · {forum.me.isPublic ? "Public" : "Private"}
                    </Text>
                    <TouchableOpacity
                      style={s.btn}
                      disabled={busyId === "join"}
                      onPress={() =>
                        run(
                          "share",
                          () =>
                            apiFetch(`/api/challenges/${challengeId}/participation`, {
                              method: "PATCH",
                              body: JSON.stringify({ isPublic: !forum.me!.isPublic }),
                            }),
                          "Couldn't change your visibility.",
                          forum.me!.isPublic
                            ? "Your membership is private again."
                            : "Your membership is now public."
                        )
                      }
                    >
                      <Text style={s.btnText}>
                        {forum.me.isPublic ? "Make private" : "Share publicly"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                  <TouchableOpacity style={s.linkBtn} onPress={leave} disabled={busyId === "join"}>
                    <Text style={s.linkText}>Leave challenge</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <Text style={s.body}>Join to meet other participants. You can share it later.</Text>
                  <View style={s.btnRow}>
                    <TouchableOpacity
                      style={s.btn}
                      disabled={busyId === "join"}
                      onPress={() => join(false)}
                    >
                      <Text style={s.btnText}>Join privately</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[s.btn, s.btnFilled]}
                      disabled={busyId === "join"}
                      onPress={() => join(true)}
                    >
                      <Text style={[s.btnText, s.btnFilledText]}>Join &amp; share</Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}
              <Text style={s.note}>
                Private memberships and private goals are never shown to other participants.
              </Text>
            </View>

            <Text style={s.sectionTitle}>Forum · public participants ({forum.participants.length})</Text>
            {forum.participants.length === 0 ? (
              <View style={s.card}>
                <Text style={s.muted}>
                  No public participants yet. Members who share their spot will show up here.
                </Text>
              </View>
            ) : (
              forum.participants.map((person) => (
                <View key={person.id} style={s.card}>
                  <TouchableOpacity
                    style={s.personRow}
                    activeOpacity={0.6}
                    onPress={() =>
                      router.push({ pathname: "/user/[id]", params: { id: person.id } })
                    }
                    accessibilityLabel={`View ${person.name}'s public profile`}
                  >
                    <View style={s.avatar}>
                      <Text style={s.avatarText}>{initials(person.name)}</Text>
                    </View>
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text style={s.personName}>{person.name}</Text>
                      {!!person.username && <Text style={s.muted}>@{person.username}</Text>}
                      <Text style={s.muted}>Joined {day(person.joinedAt)}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={UI.muted} />
                  </TouchableOpacity>

                  {person.goals.length > 0 ? (
                    <View style={s.goals}>
                      {person.goals.map((goal) => (
                        <View key={goal.id} style={s.pill}>
                          <Text style={s.pillText}>{goal.name}</Text>
                        </View>
                      ))}
                    </View>
                  ) : (
                    <Text style={s.note}>No public goals shared.</Text>
                  )}

                  {person.relationship === "none" ? (
                    <TouchableOpacity
                      style={[s.btn, s.btnFilled, s.connectBtn]}
                      disabled={busyId === person.id}
                      onPress={() => connect(person)}
                    >
                      <Text style={[s.btnText, s.btnFilledText]}>
                        {busyId === person.id ? "..." : "Connect"}
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <View style={s.statusPill}>
                      <Text style={s.statusText}>{relationshipLabel[person.relationship]}</Text>
                    </View>
                  )}
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: UI.bg },
  content: { padding: 20, paddingBottom: 40 },
  loading: { marginTop: 40 },
  card: {
    backgroundColor: UI.card,
    borderRadius: UI.radius,
    padding: 18,
    marginBottom: 10,
    ...cardShadow,
  },
  errorCard: { flexDirection: "row", alignItems: "center", gap: 10 },
  errorText: { flex: 1, fontSize: 14, color: RED },
  notice: { color: UI.greenDark, fontSize: 13, marginBottom: 10 },
  challengeTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  challengeName: { flex: 1, fontSize: 19, fontWeight: "800", color: UI.ink },
  statusPill: {
    backgroundColor: UI.greenSoft,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusText: { color: UI.greenDark, fontSize: 11, fontWeight: "700", textTransform: "capitalize" },
  leaderRow: { flexDirection: "row", alignItems: "center" },
  rankBox: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: UI.greenSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  rankText: { color: UI.greenDark, fontSize: 14, fontWeight: "800" },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: "#E8ECE8",
    overflow: "hidden",
    marginTop: 8,
  },
  progressFill: { height: "100%", borderRadius: 4, backgroundColor: UI.green },
  progressText: { fontSize: 12, color: UI.muted },
  body: { fontSize: 14, color: UI.ink, lineHeight: 21, marginTop: 10 },
  muted: { fontSize: 13, color: UI.muted, lineHeight: 19, marginTop: 4 },
  note: { fontSize: 12, color: UI.muted, lineHeight: 18, marginTop: 12 },
  sectionTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: UI.ink,
    marginTop: 12,
    marginBottom: 8,
    letterSpacing: -0.2,
  },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  btnRow: { flexDirection: "row", gap: 10, marginTop: 14 },
  btn: {
    borderWidth: 1,
    borderColor: UI.green,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: "center",
  },
  btnFilled: { backgroundColor: UI.green },
  btnText: { color: UI.green, fontSize: 13, fontWeight: "600" },
  btnFilledText: { color: "#FFF" },
  linkBtn: { alignSelf: "flex-start", marginTop: 12 },
  linkText: { color: RED, fontSize: 13, fontWeight: "600" },
  personRow: { flexDirection: "row", alignItems: "center" },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: UI.greenSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 16, fontWeight: "700", color: UI.green },
  personName: { fontSize: 15, fontWeight: "700", color: UI.ink },
  goals: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  pill: { backgroundColor: UI.greenSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  pillText: { fontSize: 12, color: UI.greenDark },
  connectBtn: { marginTop: 14, alignSelf: "flex-start" },
});
