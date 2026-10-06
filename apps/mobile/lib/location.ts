import * as Location from "expo-location";

export class PermissionError extends Error {}

export type Coords = { lat: number; lng: number };

/**
 * One fresh, reasonably accurate fix. Cleanup actions are checked against distance on
 * the server, so a stale cached position is worse than waiting a few seconds.
 */
export async function currentPosition(): Promise<Coords> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== "granted") throw new PermissionError("location_denied");
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return { lat: pos.coords.latitude, lng: pos.coords.longitude };
}

/** Last known position, for centring the map instantly. Null if none. */
export async function lastKnownPosition(): Promise<Coords | null> {
  const { status } = await Location.getForegroundPermissionsAsync();
  if (status !== "granted") return null;
  const pos = await Location.getLastKnownPositionAsync();
  return pos ? { lat: pos.coords.latitude, lng: pos.coords.longitude } : null;
}
