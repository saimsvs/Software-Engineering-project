import { ScreenHeader } from "@/components/screen-header";
import { UI, cardShadow } from "@/constants/ui";
import { apiFetch } from "@/utils/api";
import { Ionicons } from "@expo/vector-icons";
<<<<<<< HEAD
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type SharedGoal = {
=======
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/**
 * Someone else's public profile (opened by tapping a person in Community).
 * Shows only their name, @username, join date, your connection with them and
 * the goals THEY made public (US11). Public goals are read-only: no join, no edit.
 */

type Relationship = "self" | "none" | "connected" | "request_sent" | "request_received";
type Progress = {
  current: number;
  target: number;
  percent: number;
  kind: "budget" | "count";
  status: "in_progress" | "achieved" | "missed" | "over_budget";
  daysLeft: number;
};
type PublicGoal = {
>>>>>>> dev_saim
  id: string;
  name: string;
  targetValue: number;
  targetUnit: string;
  category: string | null;
  deadline: string;
<<<<<<< HEAD
  progress?: { current: number; target: number; percent: number; status: string } | null;
};

type Trend = {
  totalKg: number;
  activityCount: number;
  days: { date: string; kg: number }[];
  byCategory: { category: string; kg: number }[];
};

type PublicProfile = {
  user: { id: string; name: string; username: string };
  goals: SharedGoal[];
  challenges: { id: string; name: string; joinedAt: string }[];
  trends: Trend | null;
};

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function initials(name: string): string {
  return name.trim().charAt(0).toUpperCase() || "?";
}

export default function PublicProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const userId = String(id ?? "");

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const res = await apiFetch(`/api/users/${encodeURIComponent(userId)}/profile`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.message ?? "Couldn't load this profile.");
        setProfile(null);
        return;
      }
      const data = await res.json();
      setProfile(data.profile);
      setError("");
    } catch {
      setError("Can't reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  const maxKg = profile?.trends
    ? Math.max(1, ...profile.trends.days.map((d) => d.kg))
    : 1;

  return (
    <SafeAreaView style={s.safe} edges={["bottom"]}>
      <ScreenHeader title="Public profile" subtitle="Shared with the community" />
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
          <View style={[s.card, s.errorCard]}>
            <Ionicons name="alert-circle-outline" size={20} color="#C62828" />
            <Text style={s.errorText}>{error}</Text>
          </View>
        )}

        {profile && !loading && (
          <>
            <View style={s.card}>
              <View style={s.avatar}>
                <Text style={s.avatarText}>{initials(profile.user.name)}</Text>
              </View>
              <Text style={s.name}>{profile.user.name}</Text>
              {!!profile.user.username && (
                <Text style={s.username}>@{profile.user.username}</Text>
              )}
              <View style={s.shareNote}>
                <Ionicons name="eye-outline" size={14} color={UI.green} />
                <Text style={s.shareNoteText}>Only information shared publicly is shown here.</Text>
              </View>
            </View>

            <Text style={s.sectionTitle}>Public goals</Text>
            {profile.goals.length === 0 ? (
              <View style={s.card}>
                <Text style={s.muted}>This user hasn't shared any goals.</Text>
              </View>
            ) : (
              profile.goals.map((goal) => {
                const p = goal.progress;
                return (
                  <View key={goal.id} style={s.card}>
                    <View style={s.goalTop}>
                      <Ionicons name="flag-outline" size={18} color={UI.green} />
                      <View style={{ flex: 1, marginLeft: 10 }}>
                        <Text style={s.goalName}>{goal.name}</Text>
                        <Text style={s.muted}>
                          {goal.category ? `${goal.category} · ` : ""}
                          Due {goal.deadline.slice(0, 10)}
                        </Text>
                      </View>
                      <View style={s.publicChip}>
                        <Text style={s.publicChipText}>Public</Text>
                      </View>
                    </View>
                    {p ? (
                      <>
                        <View style={s.barTrack}>
                          <View style={[s.barFill, { width: `${Math.min(100, p.percent)}%` }]} />
                        </View>
                        <Text style={s.muted}>
                          {fmt(p.current)} of {fmt(p.target)} {goal.targetUnit} · {p.percent}%
                        </Text>
                      </>
                    ) : (
                      <Text style={s.muted}>
                        Target: {fmt(goal.targetValue)} {goal.targetUnit}
                      </Text>
                    )}
                  </View>
                );
              })
            )}

            <Text style={s.sectionTitle}>Public challenges</Text>
            {profile.challenges.length === 0 ? (
              <View style={s.card}>
                <Ionicons name="trophy-outline" size={20} color={UI.green} />
                <Text style={s.muted}>No public challenges to show.</Text>
              </View>
            ) : (
              profile.challenges.map((challenge) => (
                <TouchableOpacity
                  key={challenge.id}
                  style={s.card}
                  activeOpacity={0.6}
                  onPress={() =>
                    router.push({ pathname: "/challenges/[id]", params: { id: challenge.id } })
                  }
                  accessibilityLabel={`Open ${challenge.name} forum`}
                >
                  <View style={s.goalTop}>
                    <Ionicons name="trophy-outline" size={18} color={UI.green} />
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text style={s.challengeName}>{challenge.name}</Text>
                      <Text style={s.muted}>Joined {challenge.joinedAt.slice(0, 10)}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={UI.muted} />
                  </View>
                </TouchableOpacity>
              ))
            )}

            <Text style={s.sectionTitle}>Estimated-emission trends</Text>
            {profile.trends ? (
              <View style={s.card}>
                <Text style={s.total}>{fmt(profile.trends.totalKg)} kg CO₂e</Text>
                <Text style={s.muted}>
                  Last 7 days · {profile.trends.activityCount} activities
                </Text>
                <View style={s.chart}>
                  {profile.trends.days.map((day) => (
                    <View key={day.date} style={s.chartCol}>
                      <View style={s.chartTrack}>
                        <View
                          style={[
                            s.chartBar,
                            { height: `${Math.max(4, (day.kg / maxKg) * 100)}%` },
                          ]}
                        />
                      </View>
                      <Text style={s.chartLabel}>{day.date.slice(8)}</Text>
                    </View>
                  ))}
                </View>
                {profile.trends.byCategory.length > 0 && (
                  <View style={s.categories}>
                    {profile.trends.byCategory.map((c) => (
                      <View key={c.category} style={s.categoryPill}>
                        <Text style={s.categoryText}>
                          {c.category} · {fmt(c.kg)} kg
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            ) : (
              <View style={s.card}>
                <Ionicons name="lock-closed-outline" size={20} color={UI.muted} />
                <Text style={s.muted}>This user keeps their emission trends private.</Text>
              </View>
            )}

            <Text style={s.sectionTitle}>Your sharing settings</Text>
            <View style={s.card}>
              <Text style={s.muted}>
                Control what appears on your own public profile in Privacy settings, share individual
                goals from My Goals, and share challenge memberships from a challenge forum.
              </Text>
              <View style={s.settingsRow}>
                <TouchableOpacity style={s.settingBtn} onPress={() => router.push("/privacy")}>
                  <Text style={s.settingBtnText}>Privacy settings</Text>
                </TouchableOpacity>
                <TouchableOpacity style={s.settingBtn} onPress={() => router.push("/goals")}>
                  <Text style={s.settingBtnText}>My goals</Text>
                </TouchableOpacity>
              </View>
            </View>
          </>
        )}
      </ScrollView>
=======
  progress: Progress;
};
type Profile = {
  user: { id: string; name: string; username: string; memberSince: string };
  relationship: Relationship;
  connectionId?: string;
  publicGoals: PublicGoal[];
};

const RED = "#C62828";
const STATUS: Record<Progress["status"], { label: string; color: string; bg: string }> = {
  in_progress: { label: "In progress", color: "#1565C0", bg: "#E3F2FD" },
  achieved: { label: "Achieved", color: UI.greenDark, bg: UI.greenSoft },
  missed: { label: "Missed", color: "#6B7280", bg: "#F1F2F4" },
  over_budget: { label: "Over budget", color: RED, bg: "#FDECEA" },
};

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export default function PublicProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/users/${encodeURIComponent(String(id))}`);
      if (res.status === 404) return setStatus("missing");
      if (!res.ok) throw new Error();
      setProfile(await res.json());
      setStatus("ready");
    } catch {
      setStatus((s) => (s === "ready" ? s : "error"));
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  /** Connect / accept / reject, then reload so the button shows the new state. */
  async function act(kind: "connect" | "accept" | "reject") {
    if (!profile || busy) return;
    setBusy(true);
    setActionError("");
    try {
      const res =
        kind === "connect"
          ? await apiFetch("/api/connections", { method: "POST", body: JSON.stringify({ userId: profile.user.id }) })
          : await apiFetch(`/api/connections/${profile.connectionId}/${kind}`, { method: "POST" });
      if (!res.ok) throw new Error();
      await load();
    } catch {
      setActionError("That didn't go through. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={s.safe} edges={["bottom"]}>
      <ScreenHeader title="Profile" />

      {status === "loading" ? (
        <ActivityIndicator color={UI.green} style={{ marginTop: 32 }} />
      ) : status === "missing" ? (
        <Empty icon="person-remove-outline" title="Profile not found" text="This account may have been deleted." />
      ) : status === "error" || !profile ? (
        <Empty
          icon="cloud-offline-outline"
          title="Couldn't load this profile"
          text="Check your connection and try again."
          action={{ label: "Try again", onPress: load }}
        />
      ) : (
        <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          {/* Who this is */}
          <View style={[s.card, s.identity]}>
            <View style={s.avatar}>
              <Text style={s.avatarText}>{profile.user.name.trim().charAt(0).toUpperCase() || "?"}</Text>
            </View>
            <Text style={s.name}>{profile.user.name}</Text>
            {!!profile.user.username && <Text style={s.username}>@{profile.user.username}</Text>}
            <Text style={s.since}>
              Member since{" "}
              {new Date(profile.user.memberSince).toLocaleDateString(undefined, { month: "long", year: "numeric" })}
            </Text>

            <ConnectionAction relationship={profile.relationship} busy={busy} onAct={act} />
            {!!actionError && <Text style={s.actionError}>{actionError}</Text>}
          </View>

          {/* Their public goals (US11) */}
          <View style={s.sectionHead}>
            <Text style={s.sectionTitle}>Public goals</Text>
            {profile.publicGoals.length > 0 && <Text style={s.count}>{profile.publicGoals.length}</Text>}
          </View>

          {profile.publicGoals.length === 0 ? (
            <View style={[s.card, s.noGoals]}>
              <Ionicons name="lock-closed-outline" size={22} color={UI.muted} />
              <Text style={s.noGoalsText}>
                {profile.relationship === "self"
                  ? "You haven't made any goals public. Make one public from My Goals to show it here."
                  : `${profile.user.name.split(" ")[0]} hasn't shared any goals yet.`}
              </Text>
            </View>
          ) : (
            <>
              {profile.publicGoals.map((g) => (
                <GoalCard key={g.id} goal={g} />
              ))}
              <Text style={s.footnote}>Public goals can be viewed but not joined or edited.</Text>
            </>
          )}
        </ScrollView>
      )}
>>>>>>> dev_saim
    </SafeAreaView>
  );
}

<<<<<<< HEAD
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: UI.bg },
  content: { padding: 20, paddingBottom: 40 },
  loading: { marginTop: 40 },
  card: { backgroundColor: UI.card, borderRadius: UI.radius, padding: 18, marginBottom: 10, ...cardShadow },
  errorCard: { flexDirection: "row", alignItems: "center", gap: 10 },
  errorText: { flex: 1, fontSize: 14, color: "#C62828" },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: UI.greenSoft,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  avatarText: { fontSize: 26, fontWeight: "800", color: UI.green },
  name: { fontSize: 22, fontWeight: "800", color: UI.ink, textAlign: "center", marginTop: 12 },
  username: { fontSize: 14, color: UI.green, textAlign: "center", marginTop: 2 },
  shareNote: {
=======
function ConnectionAction({
  relationship,
  busy,
  onAct,
}: {
  relationship: Relationship;
  busy: boolean;
  onAct: (kind: "connect" | "accept" | "reject") => void;
}) {
  if (relationship === "self") {
    return <Text style={s.selfNote}>This is how other people see your profile.</Text>;
  }
  if (relationship === "connected") {
    return (
      <View style={[s.pill, { backgroundColor: UI.greenSoft }]}>
        <Ionicons name="checkmark-circle" size={16} color={UI.green} />
        <Text style={[s.pillText, { color: UI.green }]}>Connected</Text>
      </View>
    );
  }
  if (relationship === "request_sent") {
    return (
      <View style={[s.pill, { backgroundColor: UI.bg }]}>
        <Ionicons name="time-outline" size={16} color={UI.muted} />
        <Text style={[s.pillText, { color: UI.muted }]}>Request sent</Text>
      </View>
    );
  }
  if (relationship === "request_received") {
    return (
      <View style={s.actionsRow}>
        <Pressable disabled={busy} onPress={() => onAct("accept")} style={({ pressed }) => [s.primaryBtn, (pressed || busy) && s.dim]}>
          <Text style={s.primaryBtnText}>Accept request</Text>
        </Pressable>
        <Pressable disabled={busy} onPress={() => onAct("reject")} style={({ pressed }) => [s.secondaryBtn, (pressed || busy) && s.dim]}>
          <Text style={s.secondaryBtnText}>Reject</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <Pressable disabled={busy} onPress={() => onAct("connect")} style={({ pressed }) => [s.primaryBtn, s.connectBtn, (pressed || busy) && s.dim]}>
      <Ionicons name="person-add-outline" size={16} color="#fff" />
      <Text style={s.primaryBtnText}>{busy ? "Sending…" : "Connect"}</Text>
    </Pressable>
  );
}

/** Read-only goal: what it is and how it's going. No edit / join controls. */
function GoalCard({ goal }: { goal: PublicGoal }) {
  const p = goal.progress;
  const st = STATUS[p.status];
  const barColor =
    p.status === "over_budget" ? RED : p.status === "missed" ? "#9CA3AF" : p.kind === "budget" && p.status === "in_progress" ? "#F9A825" : UI.green;
  return (
    <View style={[s.card, s.goal]}>
      <View style={s.goalTop}>
        <View style={s.goalIcon}>
          <Ionicons name="flag-outline" size={18} color={UI.green} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.goalName}>{goal.name}</Text>
          <Text style={s.goalMeta}>
            {goal.category ? `${goal.category} only` : "All activities"} · Due {goal.deadline.slice(0, 10)}
            {p.daysLeft > 0 ? ` · ${p.daysLeft} day${p.daysLeft === 1 ? "" : "s"} left` : " · Ended"}
          </Text>
        </View>
        <View style={[s.statusChip, { backgroundColor: st.bg }]}>
          <Text style={[s.statusText, { color: st.color }]}>{st.label}</Text>
        </View>
      </View>
      <View style={s.barTrack}>
        <View style={[s.barFill, { width: `${p.percent}%`, backgroundColor: barColor }]} />
      </View>
      <View style={s.progressRow}>
        <Text style={s.progressText}>
          {fmt(p.current)} of {fmt(p.target)} {goal.targetUnit}
          {p.kind === "budget" ? " used" : ""}
        </Text>
        <Text style={s.progressPct}>{p.percent}%</Text>
      </View>
    </View>
  );
}

function Empty({
  icon,
  title,
  text,
  action,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  text: string;
  action?: { label: string; onPress: () => void };
}) {
  return (
    <View style={s.empty}>
      <View style={s.emptyIcon}>
        <Ionicons name={icon} size={26} color={UI.green} />
      </View>
      <Text style={s.emptyTitle}>{title}</Text>
      <Text style={s.emptyText}>{text}</Text>
      {action && (
        <Pressable onPress={action.onPress} style={({ pressed }) => [s.primaryBtn, s.connectBtn, pressed && s.dim]}>
          <Text style={s.primaryBtnText}>{action.label}</Text>
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: UI.bg },
  content: { padding: 16, paddingBottom: 32, gap: 12 },
  card: { backgroundColor: UI.card, borderRadius: UI.radius, padding: 16, ...cardShadow },
  dim: { opacity: 0.6 },

  identity: { alignItems: "center", paddingVertical: 22 },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: UI.greenSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  avatarText: { fontSize: 28, fontWeight: "800", color: UI.green },
  name: { fontSize: 22, fontWeight: "800", color: UI.ink, letterSpacing: -0.3 },
  username: { fontSize: 14, color: UI.muted, marginTop: 2 },
  since: { fontSize: 12.5, color: UI.muted, marginTop: 6 },
  selfNote: { fontSize: 13, color: UI.muted, marginTop: 14 },
  actionError: { fontSize: 12.5, color: RED, marginTop: 8, textAlign: "center" },

  pill: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, marginTop: 16 },
  pillText: { fontSize: 13.5, fontWeight: "700" },
  actionsRow: { flexDirection: "row", gap: 8, marginTop: 16 },
  primaryBtn: {
>>>>>>> dev_saim
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
<<<<<<< HEAD
    marginTop: 14,
  },
  shareNoteText: { fontSize: 12, color: UI.muted },
  sectionTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: UI.ink,
    marginTop: 12,
    marginBottom: 8,
    letterSpacing: -0.2,
  },
  muted: { fontSize: 13, color: UI.muted, lineHeight: 19 },
  goalTop: { flexDirection: "row", alignItems: "flex-start" },
  goalName: { fontSize: 15, fontWeight: "700", color: UI.ink },
  challengeName: { fontSize: 15, fontWeight: "700", color: UI.ink },
  publicChip: {
    backgroundColor: UI.greenSoft,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  publicChipText: { fontSize: 11, fontWeight: "700", color: UI.green },
  barTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: "#EDF0ED",
    overflow: "hidden",
    marginVertical: 10,
  },
  barFill: { height: "100%", borderRadius: 4, backgroundColor: UI.green },
  total: { fontSize: 24, fontWeight: "800", color: UI.ink },
  chart: { flexDirection: "row", height: 110, marginTop: 16, gap: 6 },
  chartCol: { flex: 1, alignItems: "center" },
  chartTrack: { flex: 1, width: "100%", justifyContent: "flex-end" },
  chartBar: {
    width: "100%",
    backgroundColor: UI.green,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  chartLabel: { fontSize: 10, color: UI.muted, marginTop: 4 },
  categories: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  categoryPill: { backgroundColor: UI.greenSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  categoryText: { fontSize: 11, color: UI.greenDark, fontWeight: "600" },
  settingsRow: { flexDirection: "row", gap: 10, marginTop: 14 },
  settingBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: UI.green,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
  },
  settingBtnText: { color: UI.green, fontSize: 13, fontWeight: "600" },
=======
    backgroundColor: UI.green,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  connectBtn: { marginTop: 16 },
  primaryBtnText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  secondaryBtn: { borderRadius: 12, paddingHorizontal: 18, paddingVertical: 10, backgroundColor: UI.bg },
  secondaryBtnText: { color: UI.ink, fontWeight: "700", fontSize: 14 },

  sectionHead: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, paddingHorizontal: 4 },
  sectionTitle: { fontSize: 17, fontWeight: "800", color: UI.ink },
  count: {
    fontSize: 12,
    fontWeight: "700",
    color: UI.green,
    backgroundColor: UI.greenSoft,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: "hidden",
  },
  noGoals: { alignItems: "center", gap: 8, paddingVertical: 22 },
  noGoalsText: { fontSize: 13.5, color: UI.muted, textAlign: "center", lineHeight: 19 },
  footnote: { fontSize: 12, color: UI.muted, textAlign: "center", marginTop: 2 },

  goal: { gap: 0 },
  goalTop: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  goalIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: UI.greenSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  goalName: { fontSize: 15.5, fontWeight: "700", color: UI.ink },
  goalMeta: { fontSize: 12.5, color: UI.muted, marginTop: 3, lineHeight: 17 },
  statusChip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  statusText: { fontSize: 11.5, fontWeight: "700" },
  barTrack: { height: 8, borderRadius: 4, backgroundColor: "#EEF1EE", marginTop: 14, overflow: "hidden" },
  barFill: { height: 8, borderRadius: 4 },
  progressRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 8 },
  progressText: { fontSize: 13, color: UI.ink },
  progressPct: { fontSize: 13, fontWeight: "700", color: UI.ink },

  empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32, gap: 6 },
  emptyIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: UI.greenSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  emptyTitle: { fontSize: 18, fontWeight: "700", color: UI.ink },
  emptyText: { fontSize: 14, color: UI.muted, textAlign: "center" },
>>>>>>> dev_saim
});
