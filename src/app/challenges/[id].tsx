import { ScreenHeader } from "@/components/screen-header";
import { UI, cardShadow } from "@/constants/ui";
import {
  durationText,
  rulesText,
  shortDate,
  statusLabel,
  targetText,
} from "@/utils/challengeDisplay";
import { apiFetch } from "@/utils/api";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
  isMe?: boolean;
};

type Standings = {
  status: "upcoming" | "active" | "completed";
  final: boolean;
  finalizedAt: string | null;
  direction: "at_least" | "at_most";
  target: number;
  unit: string;
  entries: LeaderboardRow[];
  me: (LeaderboardRow & { isPublic: boolean; outOf: number }) | null;
  privateCount: number;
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

type ForumPost = {
  id: string;
  challengeId: string;
  content: string;
  createdAt: string;
  author: { id: string; name: string; username: string };
};

type Forum = {
  challenge: Challenge;
  me: MyParticipation | null;
  participants: Participant[];
  leaderboard: LeaderboardRow[];
  /** Missing on servers older than the leaderboard update. */
  standings?: Standings;
  posts: ForumPost[];
};

const RED = "#C62828";
const MEDALS = ["#E0A800", "#9AA4AE", "#B87333"]; // gold, silver, bronze

/** One line on how a row is doing, worded for "at least" vs "at most" targets. */
function progressLine(row: LeaderboardRow, direction: "at_least" | "at_most", final = false): string {
  if (direction === "at_most") {
    if (!row.achieved) return `Over the limit by ${fmt(row.current - row.target)} ${row.unit}`;
    if (final) return "Stayed within the limit";
    return `${fmt(Math.max(0, row.target - row.current))} ${row.unit} left before the limit`;
  }
  if (row.achieved) return "Target met";
  const gap = `${fmt(Math.max(0, row.target - row.current))} ${row.unit}`;
  return final ? `Finished ${gap} short of the target` : `${gap} to go`;
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function initials(name: string): string {
  return name.trim().charAt(0).toUpperCase() || "?";
}

function postTime(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function ChallengeForumScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const challengeId = String(id ?? "");

  const [details, setDetails] = useState<Challenge | null>(null);
  const [forum, setForum] = useState<Forum | null>(null);
  const [notJoined, setNotJoined] = useState(false);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!challengeId) return;
    const encoded = encodeURIComponent(challengeId);
    try {
      // Challenge details are public; the forum itself is not.
      const detailsRes = await apiFetch(`/api/challenges/${encoded}`);
      if (detailsRes.ok) {
        const data = await detailsRes.json();
        setDetails(data.challenge ?? null);
      }

      const forumRes = await apiFetch(`/api/challenges/${encoded}/forum`);
      if (forumRes.status === 403) {
        setNotJoined(true);
        setForum(null);
        setError("");
        return;
      }
      if (!forumRes.ok) {
        const data = await forumRes.json().catch(() => ({}));
        setError(data.message ?? "Couldn't load this forum.");
        setForum(null);
        return;
      }
      const data = await forumRes.json();
      setForum(data);
      setNotJoined(false);
      setDetails(data.challenge ?? null);
      setError("");
    } catch {
      setError("Can't reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [challengeId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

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
        return false;
      }
      if (successMessage) setNotice(successMessage);
      await load();
      return true;
    } catch {
      setError("Can't reach the server. Check your connection and try again.");
      return false;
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

  const publishPost = async () => {
    const content = draft.trim();
    if (!content) {
      setError("Write an update before posting.");
      return;
    }
    const ok = await run(
      "post",
      () =>
        apiFetch(`/api/challenges/${challengeId}/posts`, {
          method: "POST",
          body: JSON.stringify({ content }),
        }),
      "Couldn't post your update.",
      "Update posted."
    );
    if (ok) setDraft("");
  };

  const doDeletePost = (postId: string) =>
    run(
      postId,
      () => apiFetch(`/api/challenges/${challengeId}/posts/${postId}`, { method: "DELETE" }),
      "Couldn't delete your post.",
      "Post deleted."
    );

  const deletePost = (postId: string) => {
    if (Platform.OS === "web") {
      if (globalThis.confirm?.("Delete this post?")) doDeletePost(postId);
      return;
    }
    Alert.alert("Delete post?", "This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => doDeletePost(postId) },
    ]);
  };

  const relationshipLabel: Record<Relationship, string> = {
    none: "",
    connected: "Connected",
    request_sent: "Requested",
    request_received: "Wants to connect",
  };
  const shownChallenge = details ?? forum?.challenge ?? null;
  const completed = shownChallenge?.status === "completed";
  const standings = forum?.standings;
  const direction = standings?.direction ?? (shownChallenge?.targetDirection === "at_most" ? "at_most" : "at_least");
  const leaderRows = standings?.entries ?? forum?.leaderboard ?? [];

  const toggleShare = () => {
    const isPublic = forum?.me?.isPublic ?? false;
    run(
      "share",
      () =>
        apiFetch(`/api/challenges/${challengeId}/participation`, {
          method: "PATCH",
          body: JSON.stringify({ isPublic: !isPublic }),
        }),
      "Couldn't change your visibility.",
      isPublic
        ? "You're private again. Only you can see your position."
        : "You're now on the public leaderboard."
    );
  };

  return (
    <SafeAreaView style={s.safe} edges={["bottom"]}>
      <ScreenHeader title="Challenge details" subtitle={shownChallenge?.name} />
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

        {shownChallenge && !loading && (
          <>
            <View style={s.card}>
              <View style={s.challengeTop}>
                <Ionicons name="trophy-outline" size={22} color={UI.green} />
                <Text style={s.challengeName}>{shownChallenge.name}</Text>
              </View>
              <Text style={s.body}>{shownChallenge.description}</Text>
              <View style={s.rowBetween}>
                <Text style={s.muted}>Target: {targetText(shownChallenge)}</Text>
                {!!shownChallenge.status && (
                  <View
                    style={[
                      s.statusPill,
                      shownChallenge.status === "completed" && s.statusPillCompleted,
                    ]}
                  >
                    <Text
                      style={[
                        s.statusText,
                        shownChallenge.status === "completed" && s.statusTextCompleted,
                      ]}
                    >
                      {statusLabel(shownChallenge.status)}
                    </Text>
                  </View>
                )}
              </View>
              <Text style={s.muted}>{durationText(shownChallenge)}</Text>
              <Text style={s.note}>{rulesText(shownChallenge)}</Text>
            </View>
          </>
        )}

        {notJoined && !loading && (
          <View style={s.card}>
            <Text style={s.body}>Only participants can see this forum and its posts.</Text>
            {completed ? (
              <Text style={s.muted}>This challenge has ended, so new participants can&apos;t join.</Text>
            ) : (
              <>
                <Text style={s.muted}>Join to unlock the forum and share progress.</Text>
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
                    <Text style={[s.btnText, s.btnFilledText]}>
                      {busyId === "join" ? "Joining…" : "Join & share"}
                    </Text>
                  </TouchableOpacity>
                </View>
                <Text style={s.note}>
                  Sharing puts you on the public leaderboard. If you join privately, only you see your
                  position.
                </Text>
              </>
            )}
          </View>
        )}

        {forum && !loading && (
          <>
            {standings?.me && (
              <>
                <Text style={s.sectionTitle}>Your standing</Text>
                <MyStanding
                  me={standings.me}
                  standings={standings}
                  busy={busyId === "share" || busyId === "join"}
                  onToggleShare={toggleShare}
                  onLeave={leave}
                />
              </>
            )}

            <View style={s.sectionRow}>
              <Text style={s.sectionTitle}>Leaderboard</Text>
              {!!standings && (
                <View style={[s.liveTag, standings.final && s.finalTag]}>
                  <Ionicons
                    name={standings.final ? "lock-closed" : "pulse"}
                    size={11}
                    color={standings.final ? UI.muted : UI.greenDark}
                  />
                  <Text style={[s.liveTagText, standings.final && s.finalTagText]}>
                    {standings.final ? "Final results" : standings.status === "upcoming" ? "Not started" : "Live"}
                  </Text>
                </View>
              )}
            </View>
            {leaderRows.length === 0 ? (
              <View style={s.card}>
                <Text style={s.muted}>
                  No public progress to show yet. Shared participants will appear here.
                </Text>
              </View>
            ) : (
              <View style={[s.card, s.boardCard]}>
                {leaderRows.map((row, index) => (
                  <LeaderRow
                    key={row.userId}
                    row={row}
                    direction={direction}
                    first={index === 0}
                    onPress={
                      row.isMe
                        ? undefined
                        : () => router.push({ pathname: "/user/[id]", params: { id: row.userId } })
                    }
                  />
                ))}
              </View>
            )}
            <Text style={s.boardNote}>
              {standings?.final
                ? "These results are final. Later changes to activity logs don't affect them."
                : standings?.status === "upcoming"
                  ? `Progress starts counting on ${shortDate(shownChallenge?.startDate ?? "")}.`
                  : "Updates as participants log qualifying activities."}
              {standings && standings.privateCount > 0
                ? ` ${standings.privateCount} participant${standings.privateCount === 1 ? " keeps their" : "s keep their"} spot private.`
                : ""}
            </Text>

            {!standings?.me && forum.me && (
              <>
                <Text style={s.sectionTitle}>Your participation</Text>
                <View style={s.card}>
                  <View style={s.rowBetween}>
                    <Text style={s.body}>
                      You&apos;re in · {forum.me.isPublic ? "Public" : "Private"}
                    </Text>
                    <TouchableOpacity style={s.btn} disabled={busyId === "share"} onPress={toggleShare}>
                      <Text style={s.btnText}>
                        {forum.me.isPublic ? "Make private" : "Share publicly"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                  {!completed && (
                    <TouchableOpacity style={s.linkBtn} onPress={leave} disabled={busyId === "join"}>
                      <Text style={s.linkText}>Leave challenge</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </>
            )}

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
                      <Text style={s.muted}>Joined {shortDate(person.joinedAt)}</Text>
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

            <Text style={s.sectionTitle}>Forum posts</Text>
            <View style={s.card}>
              <Text style={s.body}>Share a progress update with the group.</Text>
              <TextInput
                style={s.postInput}
                value={draft}
                onChangeText={setDraft}
                placeholder="What did you do for this challenge?"
                placeholderTextColor={UI.muted}
                multiline
                maxLength={1000}
                accessibilityLabel="Write a forum post"
              />
              <TouchableOpacity
                style={[s.btn, s.btnFilled, s.postBtn]}
                disabled={busyId === "post" || !draft.trim()}
                onPress={publishPost}
              >
                <Text style={[s.btnText, s.btnFilledText]}>
                  {busyId === "post" ? "Posting..." : "Post update"}
                </Text>
              </TouchableOpacity>
            </View>

            {forum.posts.length === 0 ? (
              <View style={s.card}>
                <Text style={s.muted}>No posts yet. Be the first to share an update.</Text>
              </View>
            ) : (
              forum.posts.map((post) => (
                <View key={post.id} style={s.card}>
                  <View style={s.rowBetween}>
                    <View style={{ flex: 1, marginRight: 10 }}>
                      <Text style={s.personName}>{post.author.name}</Text>
                      {!!post.author.username && <Text style={s.muted}>@{post.author.username}</Text>}
                    </View>
                    <Text style={s.postTime}>{postTime(post.createdAt)}</Text>
                  </View>
                  <Text style={s.postBody}>{post.content}</Text>
                  {post.author.id === forum.me?.userId && (
                    <TouchableOpacity
                      style={s.linkBtn}
                      disabled={busyId === post.id}
                      onPress={() => deletePost(post.id)}
                    >
                      <Text style={s.linkText}>{busyId === post.id ? "Deleting..." : "Delete"}</Text>
                    </TouchableOpacity>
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

/** Your own rank, progress and visibility — always visible to you, even when private. */
function MyStanding({
  me,
  standings,
  busy,
  onToggleShare,
  onLeave,
}: {
  me: NonNullable<Standings["me"]>;
  standings: Standings;
  busy: boolean;
  onToggleShare: () => void;
  onLeave: () => void;
}) {
  const over = standings.direction === "at_most" && !me.achieved;
  const started = standings.status !== "upcoming";
  return (
    <View style={[s.card, s.standingCard]}>
      <View style={s.standingTop}>
        <View style={s.bigRank} accessibilityLabel={`You are ranked ${me.rank} of ${me.outOf}`}>
          <Text style={s.bigRankText}>#{me.rank}</Text>
          <Text style={s.bigRankOf}>of {me.outOf}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.standingValue}>
            {fmt(me.current)}
            <Text style={s.standingUnit}>
              {" "}
              / {standings.direction === "at_most" ? "max " : ""}
              {fmt(me.target)} {me.unit}
            </Text>
          </Text>
          <Text style={[s.standingLine, (over || me.achieved) && { color: over ? RED : UI.greenDark }]}>
            {started ? progressLine(me, standings.direction, standings.final) : "Starts soon — log activities once it begins"}
          </Text>
        </View>
        {me.achieved && standings.direction === "at_least" && (
          <Ionicons name="checkmark-circle" size={26} color={UI.green} />
        )}
      </View>
      <View style={s.progressTrack}>
        <View
          style={[
            s.progressFill,
            over && { backgroundColor: RED },
            { width: `${Math.min(100, Math.max(0, me.percent))}%` },
          ]}
        />
      </View>
      {standings.final && (
        <Text style={s.finalLine}>
          {me.achieved ? "🎉 You completed this challenge." : "This challenge has ended."} Your result is final.
        </Text>
      )}
      <View style={[s.rowBetween, s.visibilityRow]}>
        <View style={s.visibilityInfo}>
          <Ionicons name={me.isPublic ? "globe-outline" : "lock-closed-outline"} size={15} color={UI.muted} />
          <Text style={s.visibilityText}>
            {me.isPublic ? "Shown on the public leaderboard" : "Private: only you see your position"}
          </Text>
        </View>
        <TouchableOpacity style={s.btn} disabled={busy} onPress={onToggleShare}>
          <Text style={s.btnText}>{me.isPublic ? "Make private" : "Share"}</Text>
        </TouchableOpacity>
      </View>
      {!standings.final && (
        <TouchableOpacity style={s.linkBtn} onPress={onLeave} disabled={busy}>
          <Text style={s.linkText}>Leave challenge</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

/** One leaderboard line: rank (medal for top 3), name, progress bar. */
function LeaderRow({
  row,
  direction,
  first,
  onPress,
}: {
  row: LeaderboardRow;
  direction: "at_least" | "at_most";
  first: boolean;
  onPress?: () => void;
}) {
  const medal = row.rank <= 3 ? MEDALS[row.rank - 1] : null;
  const over = direction === "at_most" && !row.achieved;
  return (
    <TouchableOpacity
      style={[s.leaderRow, !first && s.leaderDivider, row.isMe && s.leaderMine]}
      disabled={!onPress}
      onPress={onPress}
      activeOpacity={0.6}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={`Rank ${row.rank}, ${row.isMe ? "you" : row.name}, ${fmt(row.current)} of ${fmt(row.target)} ${row.unit}`}
    >
      <View style={[s.rankBox, medal ? { backgroundColor: medal } : null]}>
        <Text style={[s.rankText, medal ? { color: "#FFF" } : null]}>{row.rank}</Text>
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <View style={s.rowBetween}>
          <View style={s.leaderNameRow}>
            <Text style={s.personName} numberOfLines={1}>
              {row.name}
            </Text>
            {row.isMe && (
              <View style={s.youTag}>
                <Text style={s.youTagText}>You</Text>
              </View>
            )}
          </View>
          <Text style={[s.progressText, over && { color: RED }]}>
            {fmt(row.current)}/{fmt(row.target)} {row.unit}
          </Text>
        </View>
        <View style={[s.progressTrack, s.progressThin]}>
          <View
            style={[
              s.progressFill,
              over && { backgroundColor: RED },
              { width: `${Math.min(100, Math.max(0, row.percent))}%` },
            ]}
          />
        </View>
      </View>
      {row.achieved && direction === "at_least" && (
        <Ionicons name="checkmark-circle" size={18} color={UI.green} style={{ marginLeft: 8 }} />
      )}
    </TouchableOpacity>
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
  statusPillCompleted: { backgroundColor: "#ECECEC" },
  statusTextCompleted: { color: UI.muted },
  leaderRow: { flexDirection: "row", alignItems: "center", paddingVertical: 12, paddingHorizontal: 14 },
  leaderDivider: { borderTopWidth: 1, borderTopColor: UI.hairline },
  leaderMine: { backgroundColor: UI.greenSoft },
  leaderNameRow: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  youTag: { backgroundColor: UI.green, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  youTagText: { color: "#FFF", fontSize: 10, fontWeight: "800" },
  boardCard: { padding: 0, overflow: "hidden" },
  boardNote: { fontSize: 12, color: UI.muted, lineHeight: 18, marginTop: -2, marginBottom: 6, paddingHorizontal: 4 },
  progressThin: { height: 6, marginTop: 6 },
  sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  liveTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: UI.greenSoft,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
    marginTop: 4,
  },
  liveTagText: { fontSize: 11, fontWeight: "700", color: UI.greenDark },
  finalTag: { backgroundColor: "#ECECEC" },
  finalTagText: { color: UI.muted },
  standingCard: { borderWidth: 1, borderColor: "rgba(46,125,50,0.18)" },
  standingTop: { flexDirection: "row", alignItems: "center", gap: 14 },
  bigRank: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: UI.green,
    alignItems: "center",
    justifyContent: "center",
  },
  bigRankText: { color: "#FFF", fontSize: 22, fontWeight: "800" },
  bigRankOf: { color: "rgba(255,255,255,0.85)", fontSize: 11, fontWeight: "600" },
  standingValue: { fontSize: 22, fontWeight: "800", color: UI.ink },
  standingUnit: { fontSize: 13, fontWeight: "600", color: UI.muted },
  standingLine: { fontSize: 13, color: UI.muted, marginTop: 2 },
  finalLine: { fontSize: 13, color: UI.ink, marginTop: 12 },
  visibilityRow: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: UI.hairline },
  visibilityInfo: { flexDirection: "row", alignItems: "center", gap: 6, flex: 1 },
  visibilityText: { fontSize: 12, color: UI.muted, flexShrink: 1 },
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
  postInput: {
    borderWidth: 1,
    borderColor: UI.hairline,
    borderRadius: 12,
    backgroundColor: "#FFF",
    padding: 12,
    marginTop: 12,
    minHeight: 80,
    fontSize: 14,
    color: UI.ink,
    textAlignVertical: "top",
  },
  postBtn: { alignSelf: "flex-start", marginTop: 12 },
  postTime: { fontSize: 12, color: UI.muted, alignSelf: "flex-start" },
  postBody: { fontSize: 14, color: UI.ink, lineHeight: 21, marginTop: 12 },
});
