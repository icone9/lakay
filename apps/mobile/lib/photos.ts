import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { sessionCookieHeader } from "./auth";
import { getApiUrl } from "./config";
import { fetchWithTimeout } from "./fetch-timeout";
import type { Coords } from "./location";
import { PermissionError } from "./location";

const MAX_WIDTH = 1280;

/**
 * Camera only — never the gallery. Evidence photos must be taken now, on site.
 * Returns a compressed JPEG (~200–400 KB, small enough for a weak 3G upload), or null
 * if the user backed out.
 */
export async function takePhoto(): Promise<string | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new PermissionError("camera_denied");

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ["images"],
    quality: 1,
    exif: false,
  });
  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];

  const context = ImageManipulator.manipulate(asset.uri);
  if (asset.width > MAX_WIDTH) context.resize({ width: MAX_WIDTH });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: 0.6, format: SaveFormat.JPEG });
  return saved.uri;
}

export class UploadError extends Error {
  constructor(
    message: string,
    /** False for network failures, which are worth retrying later. */
    readonly permanent: boolean,
  ) {
    super(message);
  }
}

export async function uploadPhoto(uri: string, coords?: Coords): Promise<{ id: string }> {
  const form = new FormData();
  // React Native's FormData takes this shape for a local file.
  form.append("file", { uri, name: "photo.jpg", type: "image/jpeg" } as unknown as Blob);
  if (coords) {
    form.append("lat", String(coords.lat));
    form.append("lng", String(coords.lng));
  }

  let res: Response;
  try {
    // Photos are slow on 3G: give them longer than other calls.
    res = await fetchWithTimeout(`${getApiUrl()}/api/photos`, {
      method: "POST",
      body: form,
      headers: await sessionCookieHeader(),
      credentials: "include",
    }, 60_000);
  } catch {
    throw new UploadError("offline", false);
  }
  const body = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
  if (!res.ok || !body.id) {
    // 401 and 5xx can recover (sign back in / server back up); the rest won't.
    const permanent = res.status !== 401 && res.status < 500;
    throw new UploadError(body.error ?? "generic", permanent);
  }
  return { id: body.id };
}
