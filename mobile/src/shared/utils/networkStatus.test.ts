import NetInfo from "@react-native-community/netinfo";

import {
  isNetworkOffline,
  isNetworkOnline,
  subscribeToNetworkStatus
} from "./networkStatus";

jest.mock("@react-native-community/netinfo", () => ({
  addEventListener: jest.fn()
}));

const mockedAddEventListener = NetInfo.addEventListener as jest.MockedFunction<
  typeof NetInfo.addEventListener
>;

describe("networkStatus", () => {
  beforeEach(() => {
    mockedAddEventListener.mockReset();
  });

  it("treats disconnected or unreachable states as offline", () => {
    expect(isNetworkOnline({ isConnected: true, isInternetReachable: true })).toBe(true);
    expect(isNetworkOnline({ isConnected: null, isInternetReachable: null })).toBe(true);
    expect(isNetworkOffline({ isConnected: false, isInternetReachable: true })).toBe(true);
    expect(isNetworkOffline({ isConnected: true, isInternetReachable: false })).toBe(true);
  });

  it("returns the NetInfo unsubscribe handler", () => {
    const unsubscribe = jest.fn();
    const listener = jest.fn();
    mockedAddEventListener.mockReturnValueOnce(unsubscribe);

    expect(subscribeToNetworkStatus(listener)).toBe(unsubscribe);
    expect(mockedAddEventListener).toHaveBeenCalledWith(listener);
  });

  it("fails soft when native network subscription throws", () => {
    mockedAddEventListener.mockImplementationOnce(() => {
      throw new Error("NetInfo unavailable");
    });

    const unsubscribe = subscribeToNetworkStatus(jest.fn());

    expect(() => unsubscribe()).not.toThrow();
  });
});
