import { ScreenHeader } from "@/components/screen-header";
import { TAB_BAR_CLEARANCE, UI, cardShadow } from "@/constants/ui";
import {
  durationText,
  rulesText,
  statusLabel,
  targetText,
  type ChallengeDisplay,
} from "@/utils/challengeDisplay";
import { apiFetch } from "@/utils/api";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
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

type ChallengeItem = ChallengeDisplay & {
  id: string;
  name: string;
  description: string;
};

function ChallengeCard({
  challenge,
  onPress,
}: {
  challenge: ChallengeItem;
  onPress: () => void;
}) {
  const completed = challenge.status === "completed";
  const pillStyle =
    challenge.status === "active"
      ? s.statusActive
      : completed
      ? s.statusCompleted
      : s.statusUpcoming;

  return (
    <TouchableOpacity
      style={[s.card, completed && s.cardCompleted]}
      activeOpacity={0.65}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`View ${challenge.name} details`}
    >
      <View style={s.cardTop}>
        <View style={[s.iconBox, completed && s.iconBoxCompleted]}>
          <Ionicons name="trophy-outline" size={20} color={completed ? UI.muted : UI.green} />
        </View>
        <View style={s.cardHeading}>
          <Text style={s.challengeName}>{challenge.name}</Text>
          <Text style={s.description} numberOfLines={2}>
            {challenge.description}
          </Text>
        </View>
        <View style={[s.statusPill, pillStyle]}>
          <Text style={[s.statusText, completed && s.statusTextCompleted]}>
            {statusLabel(challenge.status)}
          </Text>
        </View>
      </View>

      <View style={s.detailRow}>
        <Ionicons name="flag-outline" size={16} color={UI.muted} />
        <Text style={s.detailText}>{targetText(challenge)}</Text>
      </View>
      <View style={s.detailRow}>
        <Ionicons name="calendar-outline" size={16} color={UI.muted} />
        <Text style={s.detailText}>{durationText(challenge)}</Text>
      </View>
      <View style={s.detailRow}>
        <Ionicons name="list-outline" size={16} color={UI.muted} />
        <Text style={s.detailText}>{rulesText(challenge)}</Text>
      </View>

      <View style={s.cardFooter}>
        <Text style={[s.footerText, completed && s.footerTextCompleted]}>View details</Text>
        <Ionicons name="chevron-forward" size={16} color={completed ? UI.muted : UI.green} />
      </View>
    </TouchableOpacity>
  );
}

/** US14 — Browse available challenges and open one for more detail. */
export default function ChallengeBrowseScreen() {
  const router = useRouter();
  const [challenges, setChallenges] = useState<ChallengeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/challenges");
      if (!res.ok) {
        setError("Couldn't load challenges. Pull down to try again.");
        return;
      }
      const data = await res.json();
      if (Array.isArray(data.challenges)) {
        setChallenges(data.challenges as ChallengeItem[]);
        setError("");
      } else {
        setError("Couldn't read the challenge list.");
      }
    } catch {
      setError("Can't reach the server. Showing the last list we have.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const openChallenge = (challenge: ChallengeItem) =>
    router.push({ pathname: "/challenges/[id]", params: { id: challenge.id } });

  const available = challenges.filter((challenge) => challenge.status !== "completed");
  const completed = challenges.filter((challenge) => challenge.status === "completed");

  return (
    <SafeAreaView style={s.safe} edges={["bottom"]}>
      <ScreenHeader
        title="Challenges"
        subtitle={`${available.length} available · ${completed.length} completed`}
        showBack={false}
      />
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
          <View style={s.notice} accessibilityLiveRegion="polite">
            <Text style={s.noticeText}>{error}</Text>
          </View>
        )}

        {!loading && challenges.length === 0 && (
          <View style={s.card}>
            <Text style={s.empty}>No challenges yet. Check back soon.</Text>
          </View>
        )}

        {available.length > 0 && (
          <>
            <Text style={s.sectionTitle}>Available challenges ({available.length})</Text>
            {available.map((challenge) => (
              <ChallengeCard
                key={challenge.id}
                challenge={challenge}
                onPress={() => openChallenge(challenge)}
              />
            ))}
          </>
        )}

        {completed.length > 0 && (
          <>
            <Text style={s.sectionTitle}>Completed challenges ({completed.length})</Text>
            <Text style={s.sectionHint}>These challenges have ended, but their history is still here.</Text>
            {completed.map((challenge) => (
              <ChallengeCard
                key={challenge.id}
                challenge={challenge}
                onPress={() => openChallenge(challenge)}
              />
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: UI.bg },
  content: { paddingHorizontal: 20, paddingBottom: TAB_BAR_CLEARANCE },
  loading: { marginTop: 40 },
  sectionTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: UI.ink,
    marginTop: 16,
    marginBottom: 8,
    letterSpacing: -0.2,
  },
  sectionHint: { fontSize: 12, color: UI.muted, marginBottom: 10 },
  card: {
    backgroundColor: UI.card,
    borderRadius: UI.radius,
    padding: 16,
    marginBottom: 12,
    ...cardShadow,
  },
  cardCompleted: { opacity: 0.78 },
  cardTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: UI.greenSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBoxCompleted: { backgroundColor: "#ECECEC" },
  cardHeading: { flex: 1 },
  challengeName: { fontSize: 16, fontWeight: "700", color: UI.ink },
  description: { fontSize: 13, color: UI.muted, lineHeight: 18, marginTop: 3 },
  statusPill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: 90,
  },
  statusActive: { backgroundColor: UI.greenSoft },
  statusUpcoming: { backgroundColor: "#FFF3E0" },
  statusCompleted: { backgroundColor: "#ECECEC" },
  statusText: { fontSize: 11, fontWeight: "700", color: UI.greenDark, textAlign: "center" },
  statusTextCompleted: { color: UI.muted },
  detailRow: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginTop: 12 },
  detailText: { flex: 1, fontSize: 13, color: UI.ink, lineHeight: 19 },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: UI.hairline,
    marginTop: 14,
    paddingTop: 12,
  },
  footerText: { fontSize: 13, fontWeight: "700", color: UI.green },
  footerTextCompleted: { color: UI.muted },
  notice: {
    backgroundColor: UI.card,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    ...cardShadow,
  },
  noticeText: { fontSize: 13, color: UI.muted },
  empty: { fontSize: 14, color: UI.muted, textAlign: "center" },
});
