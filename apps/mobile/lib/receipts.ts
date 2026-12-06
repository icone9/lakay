import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";
import { sessionCookieHeader } from "./auth";
import { getApiUrl } from "./config";
import { fetchWithTimeout } from "./fetch-timeout";

/** Receipts may be existing images; cleanup proof remains camera-only. */
export async function chooseReceipt(source: "camera" | "library"): Promise<string | null> {
  if (source === "camera") {
    if (!(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new Error("camera_denied");
  } else if (Platform.OS !== "web" && !(await ImagePicker.requestMediaLibraryPermissionsAsync()).granted) {
    throw new Error("library_denied");
  }
  const options = { mediaTypes: ["images"] as ["images"], quality: 1, exif: false };
  const result = source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.assets?.[0]; if (result.canceled || !asset) return null;
  const context = ImageManipulator.manipulate(asset.uri);
  if (asset.width > 2000 || asset.height > 2000) context.resize(asset.width >= asset.height ? { width: 2000 } : { height: 2000 });
  const image = await context.renderAsync();
  return (await image.saveAsync({ compress: 0.85, format: SaveFormat.JPEG })).uri;
}
export async function uploadReceipt(claimId: string, version: number, uri: string) {
  return uploadPrivateImage(`/api/receipts/${claimId}`, version, uri);
}
export async function uploadPrivateImage(path: string, version: number, uri: string) {
  const form = new FormData(); form.append("version", String(version));
  if (Platform.OS === "web") form.append("file", await (await fetch(uri)).blob(), "receipt.jpg");
  else form.append("file", { uri, name: "receipt.jpg", type: "image/jpeg" } as unknown as Blob);
  const response = await fetchWithTimeout(`${getApiUrl()}${path}`, { method: "POST", headers: await sessionCookieHeader(), credentials: "include", body: form }, 60_000);
  const body = await response.json().catch(() => ({})) as { id?: string; error?: string };
  if (!response.ok || !body.id) throw new Error(body.error ?? "generic");
  return body.id;
}
export async function readReceipt(receiptId: string): Promise<string> {
  return readPrivateImage(`/api/receipts/${receiptId}`);
}
export async function readPrivateImage(path: string): Promise<string> {
  const response = await fetchWithTimeout(`${getApiUrl()}${path}`, { headers: await sessionCookieHeader(), credentials: "include", cache: "no-store" }, 60_000);
  if (!response.ok) throw new Error("receipt_unavailable");
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error("receipt_unavailable")); reader.readAsDataURL(blob);
  });
}
