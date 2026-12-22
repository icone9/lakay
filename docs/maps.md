# Maps in Lakay

Lakay has two maps. They do different jobs, and they behave differently without a connection.

## 1. The map of Haiti (areas)

Communes and departments drawn by us from the commune outlines in
`packages/db/src/commune-shapes.ts` (geoBoundaries / FEWS NET, CC BY 3.0 IGO; credited
under every map). Shared logic: `packages/db/src/haiti-map.ts`. Components:
`apps/mobile/components/haiti-map.tsx` and `apps/web/app/components/haiti-map.tsx`.

Used for: the ranking map (app and `/ranking`), "Kote zòn nan ye" on area pages, choosing
your area (onboarding and "Chanje zòn ou"), and collection companies' service areas.

**Offline: works fully.** The shapes are in the app; no map service is called.

## 2. The street map (places)

MapLibre GL JS over OpenFreeMap vector tiles (OpenStreetMap data; free, no API key), in
Lakay's colours. Shared look: `packages/db/src/street-map.ts`.

- App: `apps/mobile/components/map/` — MapLibre inside a WebView. MapLibre 5.24.2 is
  written into the app bundle after install (`apps/mobile/scripts/vendor-maplibre.mjs`),
  never loaded from a CDN. Pins are clustered map layers; trash heatmap; your area outlined.
- Website: `apps/web/app/components/street-map.tsx` — loaded in the browser only, in its
  own chunk; on cleanup pages (meeting point) and area pages (open trash and depo).

**Offline: partly.**

| | Without a connection |
| --- | --- |
| MapLibre itself | Works: it is inside the app. |
| Street tiles | Need the network. Tiles seen recently may come from the WebView's cache, but nothing guarantees it. Without the street style, the map falls back to plain ground so pins and the area's outline still show. |
| Pins (reports, cleanups, depo) | The last ones seen are kept on the phone for 3 days (`apps/mobile/lib/offline-cache.ts`) and shown without a connection, with a notice. Public browsing only; nothing about the user is kept. |
| Your position | Works: GPS needs no connection. |
| Reporting trash | Works: the report and its photo are kept on the phone and sent when there is signal (`apps/mobile/lib/queue.ts`). |

## Next steps for offline

1. Done: loaded public lists are kept across restarts (see the table).
2. **Download an area's streets** (needs a development build): switch the app's street map
   to native MapLibre (`@maplibre/maplibre-react-native`), which can save an area for
   offline use ("save Delmas for offline"). It no longer runs in Expo Go, so it waits for
   the EAS build. Only the inside of `LakayMap` changes; the screens keep their props.
