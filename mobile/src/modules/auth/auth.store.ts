import { create } from "zustand";

import { ApiClientError } from "@/shared/api/errors";
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  storeTokens,
  subscribeAuthenticationExpired
} from "@/shared/api/session";

import {
  cacheAuthenticatedUser,
  clearCachedAuthenticatedUser,
  readCachedAuthenticatedUser
} from "./authCache";
import { createGuestSession, getMe, logout } from "./auth.api";
import { type TokenResponse, type User } from "./auth.schemas";
import { clearLocalSessionCaches } from "./privacy";

type AuthState = {
  user: User | null;
  ready: boolean;
  setUser: (user: User | null) => void;
  storeSession: (session: TokenResponse) => Promise<User>;
  ensureGuestSession: () => Promise<User>;
  clearSession: () => Promise<void>;
};

let sessionBootstrapPromise: Promise<User> | null = null;
let sessionBootstrapGeneration = 0;
let sessionMutationQueue: Promise<unknown> = Promise.resolve();

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  ready: false,
  setUser: (user) => set({ user, ready: true }),
  storeSession: async (session) => {
    invalidateSessionBootstrap();
    return applySession(set, get, session);
  },
  ensureGuestSession: async () => {
    const current = get().user;
    if (current) {
      return current;
    }
    if (sessionBootstrapPromise) {
      return sessionBootstrapPromise;
    }
    const bootstrapGeneration = sessionBootstrapGeneration;
    const promise = bootstrapSession(set, get, bootstrapGeneration);
    sessionBootstrapPromise = promise;
    try {
      return await promise;
    } catch (caught) {
      if (caught instanceof SessionBootstrapSupersededError && get().user) {
        return get().user as User;
      }
      throw caught;
    } finally {
      if (sessionBootstrapPromise === promise) {
        sessionBootstrapPromise = null;
      }
    }
  },
  clearSession: async () => {
    invalidateSessionBootstrap();
    await runSessionMutation(async () => {
      const refreshToken = await getRefreshToken();
      await clearTokens();
      clearCachedAuthenticatedUser();
      clearLocalSessionCaches();
      set({ user: null, ready: true });
      if (refreshToken) {
        await logout(refreshToken).catch(() => undefined);
      }
    });
  }
}));

async function bootstrapSession(
  set: (state: Partial<AuthState>) => void,
  get: () => AuthState,
  bootstrapGeneration: number
) {
  const existingAccessToken = await getAccessToken();
  const existingRefreshToken = await getRefreshToken();
  assertCurrentBootstrap(bootstrapGeneration);
  if (existingAccessToken || existingRefreshToken) {
    if (!existingAccessToken || !existingRefreshToken) {
      await clearPersistedSessionState();
      assertCurrentBootstrap(bootstrapGeneration);
      set({ user: null, ready: false });
    } else {
      try {
        const user = await getMe();
        assertCurrentBootstrap(bootstrapGeneration);
        cacheAuthenticatedUser(user);
        set({ user, ready: true });
        return user;
      } catch (caught) {
        if (shouldUseCachedUserAfterBootstrapFailure(caught)) {
          const cachedUser = readCachedAuthenticatedUser();
          if (cachedUser) {
            assertCurrentBootstrap(bootstrapGeneration);
            set({ user: cachedUser, ready: true });
            return cachedUser;
          }
          assertCurrentBootstrap(bootstrapGeneration);
          set({ user: null, ready: true });
          throw caught;
        }
        if (!isAuthenticationFailure(caught)) {
          assertCurrentBootstrap(bootstrapGeneration);
          set({ user: null, ready: true });
          throw caught;
        }
        await clearPersistedSessionState();
        assertCurrentBootstrap(bootstrapGeneration);
        set({ user: null, ready: false });
      }
    }
  }
  try {
    const session = await createGuestSession();
    return applySession(set, get, session, bootstrapGeneration);
  } catch (caught) {
    if (caught instanceof SessionBootstrapSupersededError) {
      throw caught;
    }
    assertCurrentBootstrap(bootstrapGeneration);
    set({ user: null, ready: true });
    throw caught;
  }
}

async function clearPersistedSessionState() {
  await clearTokens();
  clearCachedAuthenticatedUser();
  clearLocalSessionCaches();
}

subscribeAuthenticationExpired(() => {
  invalidateSessionBootstrap();
  clearCachedAuthenticatedUser();
  clearLocalSessionCaches();
  useAuthStore.setState({ user: null, ready: true });
});

async function applySession(
  set: (state: Partial<AuthState>) => void,
  get: () => AuthState,
  session: TokenResponse,
  bootstrapGeneration?: number
) {
  return runSessionMutation(async () => {
    if (bootstrapGeneration !== undefined) {
      assertCurrentBootstrap(bootstrapGeneration);
    }
    const previousUserId = get().user?.id ?? null;
    const previousRefreshToken = await getRefreshToken();
    if (bootstrapGeneration !== undefined) {
      assertCurrentBootstrap(bootstrapGeneration);
    }
    try {
      await storeTokens({
        accessToken: session.access_token,
        refreshToken: session.refresh_token
      });
    } catch (caught) {
      await clearTokens();
      clearCachedAuthenticatedUser();
      clearLocalSessionCaches();
      set({ user: null, ready: true });
      void logout(session.refresh_token).catch(() => undefined);
      if (previousRefreshToken && previousRefreshToken !== session.refresh_token) {
        void logout(previousRefreshToken).catch(() => undefined);
      }
      throw caught;
    }
    if (bootstrapGeneration !== undefined) {
      assertCurrentBootstrap(bootstrapGeneration);
    }
    if (previousUserId && previousUserId !== session.user.id) {
      clearLocalSessionCaches();
    }
    cacheAuthenticatedUser(session.user);
    set({ user: session.user, ready: true });
    if (previousRefreshToken && previousRefreshToken !== session.refresh_token) {
      void logout(previousRefreshToken).catch(() => undefined);
    }
    return session.user;
  });
}

function runSessionMutation<T>(operation: () => Promise<T>) {
  const queued = sessionMutationQueue.then(operation, operation);
  sessionMutationQueue = queued.catch(() => undefined);
  return queued;
}

function invalidateSessionBootstrap() {
  sessionBootstrapGeneration += 1;
  sessionBootstrapPromise = null;
}

function assertCurrentBootstrap(bootstrapGeneration: number) {
  if (bootstrapGeneration !== sessionBootstrapGeneration) {
    throw new SessionBootstrapSupersededError();
  }
}

class SessionBootstrapSupersededError extends Error {
  constructor() {
    super("Session bootstrap was superseded.");
  }
}

function isAuthenticationFailure(caught: unknown) {
  return caught instanceof ApiClientError && (caught.status === 401 || caught.status === 403);
}

function shouldUseCachedUserAfterBootstrapFailure(caught: unknown) {
  return (
    caught instanceof ApiClientError &&
    ((caught.status === 0 &&
      (caught.code === "network_error" || caught.code === "request_timeout")) ||
      caught.status === 429 ||
      caught.status >= 500)
  );
}
