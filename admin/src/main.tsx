import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter
} from "@tanstack/react-router";
import * as Sentry from "@sentry/react";
import React, { useState } from "react";
import ReactDOM from "react-dom/client";

import "./styles.css";
import { hasStoredAdminAccessToken, subscribeToAdminAuthExpired } from "./api/client";
import {
  adminQueryRetryDelay,
  shouldRetryAdminQuery
} from "./api/queryRetries";
import { AdminShell } from "./components/AdminShell";
import { resolveSentryDsnFromEnvironment } from "./config/observability";
import { LoginPanel } from "./components/LoginPanel";
import { AuditRoute } from "./routes/AuditRoute";
import { PlacesRoute } from "./routes/PlacesRoute";
import { QualityRoute } from "./routes/QualityRoute";
import { ReportsRoute } from "./routes/ReportsRoute";

const sentryDsn = resolveSentryDsnFromEnvironment(import.meta.env.VITE_SENTRY_DSN);
if (sentryDsn) {
  Sentry.init({
    dsn: sentryDsn,
    tracesSampleRate: 0.2
  });
}

const rootRoute = createRootRoute({
  component: AdminShell
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: PlacesRoute
});

const reportsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/reports",
  component: ReportsRoute
});

const qualityRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/quality",
  component: QualityRoute
});

const auditRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/audit",
  component: AuditRoute
});

const routeTree = rootRoute.addChildren([indexRoute, reportsRoute, qualityRoute, auditRoute]);
const router = createRouter({ routeTree });

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: shouldRetryAdminQuery,
      retryDelay: adminQueryRetryDelay
    },
    mutations: {
      retry: false
    }
  }
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

function App() {
  const [loggedIn, setLoggedIn] = useState(() => hasStoredAdminAccessToken());

  React.useEffect(() => {
    const handleAuthExpired = () => {
      queryClient.clear();
      setLoggedIn(false);
    };
    return subscribeToAdminAuthExpired(handleAuthExpired);
  }, []);

  if (!loggedIn) {
    return (
      <LoginPanel
        onLogin={() => {
          queryClient.clear();
          setLoggedIn(true);
        }}
      />
    );
  }
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Admin root element was not found.");
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
