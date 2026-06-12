import { useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Link } from "expo-router";

import { Button } from "@/shared/ui/Button";
import { StitchBottomNav, StitchTopBar } from "@/shared/ui/StitchShell";
import { stitch, stitchShadow, stitchType } from "@/shared/ui/stitch";
import { formatDisplayLabel } from "@/shared/utils/formatDisplayLabel";
import { formatTextSnippet } from "@/shared/utils/formatTextSnippet";

import {
  AUTH_DISPLAY_NAME_MAX_LENGTH,
  AUTH_EMAIL_MAX_LENGTH,
  AUTH_PASSWORD_MAX_LENGTH,
  loginAccount,
  registerAccount
} from "../auth.api";
import { useAuthStore } from "../auth.store";
import { deleteCurrentAccountData } from "../privacy";

export function AccountScreen() {
  const user = useAuthStore((state) => state.user);
  const storeSession = useAuthStore((state) => state.storeSession);
  const clearSession = useAuthStore((state) => state.clearSession);
  const ensureGuestSession = useAuthStore((state) => state.ensureGuestSession);
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const displayAccountIdentity =
    formatTextSnippet(user?.display_name) ||
    formatTextSnippet(user?.email) ||
    "Guest traveler";
  const displayAuthProvider = formatDisplayLabel(user?.auth_provider) || "Account";

  function clearAuthFormInputs() {
    setEmail("");
    setDisplayName("");
    setPassword("");
  }

  function clearAuthPasswordInput() {
    setPassword("");
  }

  async function submit(mode: "login" | "register") {
    if (busy) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const session =
        mode === "login"
          ? await loginAccount({ email, password })
          : await registerAccount({ email, password, displayName });
      await storeSession(session);
      clearAuthFormInputs();
    } catch (caught) {
      clearAuthPasswordInput();
      setError(errorMessage(caught, "Account request failed."));
    } finally {
      setBusy(false);
    }
  }

  async function deleteCurrentAccount() {
    if (busy) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await deleteCurrentAccountData({ clearSession, ensureGuestSession });
      clearAuthFormInputs();
    } catch (caught) {
      setError(errorMessage(caught, "Account deletion failed."));
    } finally {
      setBusy(false);
    }
  }

  async function switchToGuestMode() {
    if (busy) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await clearSession();
      await ensureGuestSession();
      clearAuthFormInputs();
    } catch (caught) {
      setError(errorMessage(caught, "Guest session failed."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.screen}>
      <StitchTopBar />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Settings & Account</Text>
      <Text style={styles.subtitle}>Manage your preferences and personal information.</Text>
      {user ? (
        <View style={styles.current}>
          <Text style={styles.currentLabel}>Signed in as</Text>
          <Text numberOfLines={2} style={styles.currentValue}>
            {displayAccountIdentity}
          </Text>
          <Text numberOfLines={1} style={styles.currentMeta}>
            {displayAuthProvider}
          </Text>
        </View>
      ) : null}
      <Link href="/preferences" asChild>
        <Pressable
          accessibilityLabel="Open travel preferences"
          accessibilityHint="Shows interests, budget, walking, language, and accessibility settings."
          accessibilityRole="link"
          style={styles.settingsLink}
        >
          <View>
            <Text style={styles.settingsLinkTitle}>Travel Preferences</Text>
            <Text style={styles.settingsLinkDetail}>
              Interests, budget, walking, language, and accessibility
            </Text>
          </View>
          <Text style={styles.settingsLinkArrow}>{">"}</Text>
        </Pressable>
      </Link>

      <TextInput
        accessibilityLabel="Email address"
        accessibilityHint="Enter the email address for this account."
        value={email}
        onChangeText={(value) => setEmail(boundedAuthInputValue(value, AUTH_EMAIL_MAX_LENGTH))}
        placeholder="Email"
        autoCapitalize="none"
        keyboardType="email-address"
        maxLength={AUTH_EMAIL_MAX_LENGTH}
        style={styles.input}
      />
      <TextInput
        accessibilityLabel="Display name"
        accessibilityHint="Enter the display name for new account registration."
        value={displayName}
        onChangeText={(value) =>
          setDisplayName(boundedAuthInputValue(value, AUTH_DISPLAY_NAME_MAX_LENGTH))
        }
        placeholder="Display name"
        maxLength={AUTH_DISPLAY_NAME_MAX_LENGTH}
        style={styles.input}
      />
      <TextInput
        accessibilityLabel="Password"
        accessibilityHint="Enter the password for this account."
        value={password}
        onChangeText={(value) =>
          setPassword(boundedAuthInputValue(value, AUTH_PASSWORD_MAX_LENGTH))
        }
        placeholder="Password"
        secureTextEntry
        maxLength={AUTH_PASSWORD_MAX_LENGTH}
        style={styles.input}
      />
      {error ? (
        <Text numberOfLines={3} style={styles.error}>
          {error}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button
          label={busy ? "Working" : "Sign in"}
          accessibilityLabel={busy ? "Signing in" : "Sign in"}
          accessibilityHint="Signs in with the entered email and password."
          disabled={busy}
          onPress={() => {
            void submit("login");
          }}
          style={styles.action}
        />
        <Button
          label="Create account"
          accessibilityLabel="Create account"
          accessibilityHint="Creates an account with the entered email, display name, and password."
          variant="secondary"
          disabled={busy}
          onPress={() => {
            void submit("register");
          }}
          style={styles.action}
        />
      </View>
      <Button
        label="Use guest mode"
        accessibilityLabel="Use guest mode"
        accessibilityHint="Clears this session and continues as a guest."
        variant="ghost"
        disabled={busy}
        onPress={() => {
          void switchToGuestMode();
        }}
      />
      <Button
        label="Delete account data"
        accessibilityLabel="Delete account data"
        accessibilityHint="Opens a confirmation before deleting this account data."
        variant="ghost"
        disabled={busy}
        onPress={() => {
          Alert.alert("Delete account data", "This removes your account from this app.", [
            { text: "Cancel", style: "cancel" },
            {
              text: "Delete",
              style: "destructive",
              onPress: () => {
                void deleteCurrentAccount();
              }
            }
          ]);
        }}
      />
      </ScrollView>
      <StitchBottomNav active="profile" />
    </View>
  );
}

function errorMessage(caught: unknown, fallback: string) {
  return formatTextSnippet(caught instanceof Error ? caught.message : null) || fallback;
}

function boundedAuthInputValue(value: string, maxLength: number) {
  return value.slice(0, maxLength);
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: stitch.color.background
  },
  scroll: {
    flex: 1,
    backgroundColor: stitch.color.background
  },
  content: {
    paddingHorizontal: stitch.space.margin,
    paddingTop: 32,
    paddingBottom: 132,
    gap: 14
  },
  title: {
    ...stitchType.headlineLargeMobile,
    color: stitch.color.primary,
    fontSize: 34,
    lineHeight: 40
  },
  subtitle: {
    ...stitchType.bodyLarge,
    color: stitch.color.onSurfaceVariant,
    marginBottom: 18
  },
  current: {
    borderRadius: stitch.radius.lg,
    backgroundColor: stitch.color.surfaceLowest,
    borderWidth: 1,
    borderColor: stitch.color.outlineVariant,
    padding: 16,
    ...stitchShadow
  },
  currentLabel: {
    ...stitchType.labelSmall,
    color: stitch.color.onSurfaceVariant,
    fontWeight: "700"
  },
  currentValue: {
    marginTop: 4,
    ...stitchType.headlineMedium,
    color: stitch.color.primary
  },
  currentMeta: {
    marginTop: 4,
    color: stitch.color.secondary,
    fontWeight: "800",
    textTransform: "capitalize"
  },
  settingsLink: {
    minHeight: 82,
    borderRadius: stitch.radius.lg,
    borderWidth: 1,
    borderColor: stitch.color.outlineVariant,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
    backgroundColor: stitch.color.surfaceLowest,
    ...stitchShadow
  },
  settingsLinkTitle: {
    ...stitchType.labelMedium,
    color: stitch.color.onSurface,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "700"
  },
  settingsLinkDetail: {
    ...stitchType.labelMedium,
    color: stitch.color.onSurfaceVariant,
    marginTop: 2
  },
  settingsLinkArrow: {
    color: stitch.color.outline,
    fontSize: 24,
    fontWeight: "700"
  },
  input: {
    minHeight: 56,
    borderRadius: stitch.radius.lg,
    borderWidth: 1,
    borderColor: stitch.color.outlineVariant,
    backgroundColor: stitch.color.surfaceLowest,
    paddingHorizontal: 12,
    color: stitch.color.primary
  },
  error: {
    color: stitch.color.error,
    fontWeight: "800"
  },
  actions: {
    gap: 10
  },
  action: {
    width: "100%"
  }
});
