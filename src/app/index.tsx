import { Logo } from "@/components/logo";
import { hasSavedSession, verifySessionInBackground } from "@/utils/session";
import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

type AuthState = "checking" | "loggedOut" | "loggedIn";

export default function Index() {
  const [state, setState] = useState<AuthState>("checking");

  useEffect(() => {
    // Decided from the phone alone, so opening never waits for the server.
    hasSavedSession()
      .then((signedIn) => {
        setState(signedIn ? "loggedIn" : "loggedOut");
        if (signedIn) verifySessionInBackground();
      })
      .catch(() => setState("loggedOut"));
  }, []);

  if (state === "checking") {
    return (
      <View style={styles.splash}>
        <Logo size={72} />
        <Text style={styles.title}>CarbonTrail</Text>
        <ActivityIndicator color="#2E7D32" style={{ marginTop: 16 }} />
      </View>
    );
  }

  return <Redirect href={state === "loggedIn" ? "/home" : "/login"} />;
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: "#F5F7F5",
    justifyContent: "center",
    alignItems: "center",
  },
  title: { fontSize: 22, fontWeight: "bold", color: "#2E7D32", marginTop: 8 },
});
