import { z } from "zod";

export const latLng = {
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
};

/** Haiti's bounding box (with a margin). Rejects GPS that's obviously elsewhere. */
export function inHaiti(lat: number, lng: number): boolean {
  return lat >= 17.9 && lat <= 20.2 && lng >= -74.6 && lng <= -71.5;
}

export const bounds = z
  .object({
    minLat: z.number(),
    maxLat: z.number(),
    minLng: z.number(),
    maxLng: z.number(),
  })
  .refine((b) => b.maxLat - b.minLat <= 2 && b.maxLng - b.minLng <= 2, {
    message: "area_too_large",
  });
