import { clearTokens, getAccessToken, getRefreshToken, storeTokens } from "@/shared/api/session";

import { createGuestSession, getMe } from "./auth.api";
import { useAuthStore } from "./auth.store";
import { clearCachedAuthenticatedUser } from "./authCache";
import { clearLocalSessionCaches } from "./privacy";

jest.mock("@/shared/api/session", () => ({
  clearTokens: jest.fn(),
  getAccessToken: jest.fn(),
  getRefreshToken: jest.fn(),
  storeTokens: jest.fn(),
  subscribeAuthenticationExpired: jest.fn(() => jest.fn())
}));

jest.mock("./auth.api", () => ({
  createGuestSession: jest.fn(),
  getMe: jest.fn(),
  logout: jest.fn()
}));

jest.mock("./authCache", () => ({
  cacheAuthenticatedUser: jest.fn(),
  clearCachedAuthenticatedUser: jest.fn(),
  readCachedAuthenticatedUser: jest.fn()
}));

jest.mock("./privacy", () => ({
  clearLocalSessionCaches: jest.fn()
}));

const mockedClearTokens = clearTokens as jest.MockedFunction<typeof clearTokens>;
const mockedGetAccessToken = getAccessToken as jest.MockedFunction<typeof getAccessToken>;
const mockedGetRefreshToken = getRefreshToken as jest.MockedFunction<typeof getRefreshToken>;
const mockedStoreTokens = storeTokens as jest.MockedFunction<typeof storeTokens>;
const mockedCreateGuestSession = createGuestSession as jest.MockedFunction<
  typeof createGuestSession
>;
const mockedGetMe = getMe as jest.MockedFunction<typeof getMe>;
const mockedClearCachedAuthenticatedUser =
  clearCachedAuthenticatedUser as jest.MockedFunction<typeof clearCachedAuthenticatedUser>;
const mockedClearLocalSessionCaches = clearLocalSessionCaches as jest.MockedFunction<
  typeof clearLocalSessionCaches
>;

const guestUser = {
  id: "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
  email: null,
  display_name: null,
  avatar_url: null,
  auth_provider: "guest",
  role: "user"
} as const;

const guestSession = {
  access_token: "a".repeat(32),
  refresh_token: "b".repeat(32),
  token_type: "bearer",
  user: guestUser
} as const;

describe("mobile auth store bootstrap", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({ user: null, ready: false });
  });

  it("clears partial secure-store sessions before creating a guest session", async () => {
    mockedGetAccessToken.mockResolvedValue("x".repeat(32));
    mockedGetRefreshToken.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    mockedCreateGuestSession.mockResolvedValue(guestSession);

    await expect(useAuthStore.getState().ensureGuestSession()).resolves.toEqual(guestUser);

    expect(mockedGetMe).not.toHaveBeenCalled();
    expect(mockedClearTokens).toHaveBeenCalledTimes(1);
    expect(mockedClearCachedAuthenticatedUser).toHaveBeenCalledTimes(1);
    expect(mockedClearLocalSessionCaches).toHaveBeenCalledTimes(1);
    expect(mockedCreateGuestSession).toHaveBeenCalledTimes(1);
    expect(mockedStoreTokens).toHaveBeenCalledWith({
      accessToken: guestSession.access_token,
      refreshToken: guestSession.refresh_token
    });
    expect(useAuthStore.getState().user).toEqual(guestUser);
  });

  it("does not let stale guest bootstrap restore a cleared session", async () => {
    let resolveGuestSession: (session: typeof guestSession) => void = () => undefined;
    mockedGetAccessToken.mockResolvedValue(null);
    mockedGetRefreshToken.mockResolvedValue(null);
    mockedCreateGuestSession.mockReturnValue(
      new Promise((resolve) => {
        resolveGuestSession = resolve;
      })
    );

    const bootstrap = useAuthStore.getState().ensureGuestSession();
    await Promise.resolve();

    const clearSession = useAuthStore.getState().clearSession();
    resolveGuestSession(guestSession);

    await expect(bootstrap).rejects.toThrow("Session bootstrap was superseded.");
    await clearSession;

    expect(mockedStoreTokens).not.toHaveBeenCalled();
    expect(mockedClearTokens).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().user).toBeNull();
  });
});
