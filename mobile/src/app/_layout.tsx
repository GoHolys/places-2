import "react-native-reanimated";

import Constants from "expo-constants";
import * as Sentry from "@sentry/react-native";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";

import { useAuthStore } from "@/modules/auth/auth.store";
import {
  mobileQueryRetryDelay,
  shouldRetryMobileQuery
} from "@/shared/api/queryRetries";
import { resolveSentryDsnFromEnvironment } from "@/shared/config/observability";
import { isNetworkOnline, subscribeToNetworkStatus } from "@/shared/utils/networkStatus";

onlineManager.setEventListener((setOnline) =>
  subscribeToNetworkStatus((state) => {
    setOnline(isNetworkOnline(state));
  })
);

const sentryDsn = resolveSentryDsnFromEnvironment([
  process.env.EXPO_PUBLIC_SENTRY_DSN,
  Constants.expoConfig?.extra?.sentryDsn
]);
if (sentryDsn) {
  Sentry.init({
    dsn: sentryDsn,
    enableNative: true,
    tracesSampleRate: 0.2
  });
}

export default function RootLayout() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: shouldRetryMobileQuery,
            retryDelay: mobileQueryRetryDelay
          },
          mutations: {
            retry: false
          }
        }
      })
  );
  return (
    <QueryClientProvider client={queryClient}>
      <AuthBootstrap />
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="place/[placeId]" />
        <Stack.Screen name="saved" />
        <Stack.Screen name="preferences" />
        <Stack.Screen name="account" />
      </Stack>
    </QueryClientProvider>
  );
}

function AuthBootstrap() {
  const ensureGuestSession = useAuthStore((state) => state.ensureGuestSession);

  useEffect(() => {
    void ensureGuestSession().catch(() => undefined);
  }, [ensureGuestSession]);

  return null;
}
