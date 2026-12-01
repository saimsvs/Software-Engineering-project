import { apiFetch } from "@/utils/api";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

type OwnedChallenge = {
  id: string;
  name: string;
};

type ChallengeMember = {
  userId: string;
  name: string;
  username: string;
  joinedAt: string;
  isPublic: boolean;
};

type ForumPost = {
  id: string;
  content: string;
  createdAt: string;
  author: {
    id: string;
    name: string;
    username: string;
  } | null;
};

export default function ChallengeModerationPanel() {
  const [challenges, setChallenges] = useState<OwnedChallenge[]>([]);
  const [selected, setSelected] = useState<OwnedChallenge | null>(null);
  const [posts, setPosts] = useState<ForumPost[]>([]);
  const [members, setMembers] = useState<ChallengeMember[]>([]);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const loadChallenges = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch("/api/challenges/organizer/mine");
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Could not load challenges");
      setChallenges(data.challenges ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load challenges");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadChallenges();
  }, [loadChallenges]);

  const openForum = async (challenge: OwnedChallenge) => {
    setSelected(challenge);
    setPosts([]);
    setMembers([]);
    setLoading(true);
    setError("");

    try {
      const [postRes, memberRes] = await Promise.all([
        apiFetch(`/api/challenges/${challenge.id}/moderation/posts`),
        apiFetch(`/api/challenges/${challenge.id}/moderation/members`),
      ]);

      const [postData, memberData] = await Promise.all([
        postRes.json(),
        memberRes.json(),
      ]);

      if (!postRes.ok) {
        throw new Error(postData.message ?? "Could not load forum");
      }
      if (!memberRes.ok) {
        throw new Error(memberData.message ?? "Could not load members");
      }

      setPosts(postData.posts ?? []);
      setMembers(memberData.members ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load forum");
    } finally {
      setLoading(false);
    }
  };

  const removePost = async (post: ForumPost) => {
    if (!selected || busyId) return;
    setBusyId(post.id);
    setError("");

    try {
      const res = await apiFetch(
        `/api/challenges/${selected.id}/moderation/posts/${post.id}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Could not delete post");

      setPosts((old) => old.filter((p) => p.id !== post.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete post");
    } finally {
      setBusyId(null);
    }
  };

  const removeMember = async (member: ChallengeMember) => {
    if (!selected || busyMemberId) return;

    setBusyMemberId(member.userId);
    setError("");

    try {
      const res = await apiFetch(
        `/api/challenges/${selected.id}/moderation/members/${member.userId}`,
        { method: "DELETE" }
      );

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message ?? "Could not remove member");
      }

      setMembers((old) =>
        old.filter((m) => m.userId !== member.userId)
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not remove member"
      );
    } finally {
      setBusyMemberId(null);
    }
  };

  const confirmMemberRemoval = (member: ChallengeMember) => {
    const message =
      `Remove ${member.name} from this challenge? ` +
      "They will lose membership but can join again.";

    if (Platform.OS === "web") {
      if (globalThis.confirm(message)) {
        void removeMember(member);
      }
      return;
    }

    Alert.alert("Remove member?", message, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () => void removeMember(member),
      },
    ]);
  };

  const confirmRemoval = (post: ForumPost) => {
    if (Platform.OS === "web") {
      if (globalThis.confirm("Remove this post from the forum?")) {
        void removePost(post);
      }
      return;
    }

    Alert.alert("Remove post?", "This cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () => void removePost(post),
      },
    ]);
  };

  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <Text style={styles.title}>Moderate Challenge Forums</Text>
        <TouchableOpacity onPress={() => void loadChallenges()}>
          <Text style={styles.link}>Refresh</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.hint}>
        Review and remove posts in challenges you organize.
      </Text>

      {challenges.map((challenge) => (
        <TouchableOpacity
          key={challenge.id}
          style={styles.challengeButton}
          onPress={() => void openForum(challenge)}
        >
          <Text style={styles.challengeName}>{challenge.name}</Text>
          <Text style={styles.link}>View Forum</Text>
        </TouchableOpacity>
      ))}

      {!loading && challenges.length === 0 && !error && (
        <Text style={styles.hint}>No challenges owned by this organizer.</Text>
      )}

      {loading && <ActivityIndicator color="#228B5A" />}

      {!!error && <Text style={styles.error}>{error}</Text>}

      {selected && (
        <View style={styles.forum}>
          <View style={styles.heading}>
            <Text style={styles.forumTitle}>{selected.name} — Forum</Text>
            <TouchableOpacity onPress={() => void openForum(selected)}>
              <Text style={styles.link}>Reload Posts</Text>
            </TouchableOpacity>
          </View>

          {!loading && posts.length === 0 && !error && (
            <Text style={styles.hint}>No posts in this forum yet.</Text>
          )}

          <Text style={styles.forumTitle}>
            Members ({members.length})
          </Text>

          {!loading && members.length === 0 && !error && (
            <Text style={styles.hint}>No members have joined yet.</Text>
          )}

          {members.map((member) => (
            <View key={member.userId} style={styles.post}>
              <Text style={styles.author}>
                {member.name} (@{member.username})
              </Text>
              <Text selectable style={styles.userId}>
                User ID: {member.userId}
              </Text>
              <Text style={styles.date}>
                Joined: {new Date(member.joinedAt).toLocaleDateString()}
                {" · "}
                {member.isPublic ? "Public" : "Private"}
              </Text>

              <TouchableOpacity
                style={styles.removeButton}
                disabled={busyMemberId !== null}
                onPress={() => confirmMemberRemoval(member)}
              >
                <Text style={styles.removeText}>
                  {busyMemberId === member.userId
                    ? "Removing..."
                    : "Remove Member"}
                </Text>
              </TouchableOpacity>
            </View>
          ))}

          <Text style={styles.forumTitle}>Forum Posts ({posts.length})</Text>

          {posts.map((post) => (
            <View key={post.id} style={styles.post}>
              <Text style={styles.author}>
                {post.author?.name ?? "Unknown participant"}
                {post.author ? ` (@${post.author.username})` : ""}
              </Text>
              <Text selectable style={styles.userId}>
                User ID: {post.author?.id ?? "Unavailable"}
              </Text>
              <Text style={styles.date}>
                {new Date(post.createdAt).toLocaleString()}
              </Text>
              <Text style={styles.content}>{post.content}</Text>
              <TouchableOpacity
                style={styles.removeButton}
                disabled={busyId !== null}
                onPress={() => confirmRemoval(post)}
              >
                <Text style={styles.removeText}>
                  {busyId === post.id ? "Removing..." : "Remove Post"}
                </Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    padding: 18,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    gap: 12,
  },
  heading: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  title: {
    fontSize: 20,
    fontWeight: "800",
    color: "#1B2B22",
    flex: 1,
  },
  forumTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1B2B22",
    flex: 1,
  },
  hint: { color: "#657067", fontSize: 13 },
  link: { color: "#228B5A", fontWeight: "700" },
  challengeButton: {
    padding: 14,
    borderRadius: 10,
    backgroundColor: "#F0F7F1",
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  challengeName: { color: "#1B2B22", fontWeight: "600", flex: 1 },
  forum: { marginTop: 8, gap: 12 },
  post: {
    padding: 14,
    borderWidth: 1,
    borderColor: "#E4EAE5",
    borderRadius: 10,
    gap: 6,
  },
  author: { fontWeight: "700", color: "#1B2B22" },
  userId: {
    fontSize: 11,
    color: "#657067",
    fontFamily: "monospace",
  },
  date: { fontSize: 11, color: "#657067" },
  content: { fontSize: 14, color: "#263B2C" },
  removeButton: {
    alignSelf: "flex-start",
    backgroundColor: "#FEE4E2",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
  },
  removeText: { color: "#B42318", fontWeight: "700" },
  error: { color: "#B42318", fontSize: 13 },
});
