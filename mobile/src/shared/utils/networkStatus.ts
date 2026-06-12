import NetInfo, { type NetInfoState } from "@react-native-community/netinfo";

type NetworkReachabilityState = Pick<
  NetInfoState,
  "isConnected" | "isInternetReachable"
>;

export function subscribeToNetworkStatus(
  onStatusChange: (state: NetInfoState) => void
): () => void {
  try {
    return NetInfo.addEventListener(onStatusChange);
  } catch {
    return () => undefined;
  }
}

export function isNetworkOnline(state: NetworkReachabilityState) {
  return state.isConnected !== false && state.isInternetReachable !== false;
}

export function isNetworkOffline(state: NetworkReachabilityState) {
  return state.isConnected === false || state.isInternetReachable === false;
}
