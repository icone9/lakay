import { HIDDEN_LAYERS, LAKAY_PAINT, PIN_ICONS, pinIconSvg, STYLE_URL, type PinIconName } from '@lakay/db/street-map';
import type { GeoJSONSource, Map as MapLibre } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import type { StreetPin } from '../lib/street';

export type StreetMapProps = {
  center: { lat: number; lng: number };
  zoom?: number;
  pins: readonly StreetPin[];
  /** Flat [lng, lat, …] rings of an area, outlined. */
  outline?: readonly (readonly number[])[];
  /** Frame the whole outline instead of `center` and `zoom`. */
  fitOutline?: boolean;
  /** What the map shows, for screen readers; a list on the page has the same places. */
  label: string;
  className?: string;
};

type Feature = { type: 'Feature'; geometry: { type: 'Point'; coordinates: [number, number] }; properties: Omit<StreetPin, 'lat' | 'lng'> & { trash: number } };
const collection = (pins: readonly StreetPin[]) => ({
  type: 'FeatureCollection' as const,
  features: pins.map((p): Feature => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lng, p.lat] }, properties: { id: p.id, color: p.color, icon: p.icon, label: p.label, trash: p.icon === 'trash' ? 1 : 0 } })),
});

/**
 * The street map on the website, as in the app: OpenFreeMap in Lakay's colours, pins grouped
 * when they crowd. MapLibre is loaded in the browser only, after the page; scrolling the
 * page never zooms the map (two fingers, or Ctrl / ⌘ and the wheel, do).
 */
export function StreetMap({ center, zoom = 14, pins, outline = [], fitOutline = false, label, className = '' }: StreetMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibre | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let gone = false;
    (async () => {
      try {
        const [{ default: maplibregl }] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl.css')]);
        if (gone || !box.current) return;
        const m = new maplibregl.Map({
          container: box.current, style: STYLE_URL, center: [center.lng, center.lat], zoom,
          attributionControl: { compact: true }, cooperativeGestures: true, pitchWithRotate: false, dragRotate: false,
        });
        m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
        map.current = m;
        m.on('load', () => {
          for (const [id, paint] of Object.entries(LAKAY_PAINT)) if (m.getLayer(id)) for (const [prop, value] of Object.entries(paint)) m.setPaintProperty(id, prop, value);
          for (const id of HIDDEN_LAYERS) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', 'none');
          for (const name of Object.keys(PIN_ICONS) as PinIconName[]) {
            const img = new Image(48, 48);
            img.onload = () => { if (!m.hasImage(name)) m.addImage(name, img, { pixelRatio: 2 }); };
            img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(pinIconSvg(name))}`;
          }
          m.addSource('outline', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
          m.addLayer({ id: 'outline-fill', type: 'fill', source: 'outline', paint: { 'fill-color': '#C6F135', 'fill-opacity': 0.08 } });
          m.addLayer({ id: 'outline-line', type: 'line', source: 'outline', paint: { 'line-color': '#121412', 'line-opacity': 0.55, 'line-width': 2, 'line-dasharray': [2, 1.5] } });
          m.addSource('pins', { type: 'geojson', data: collection([]), cluster: true, clusterRadius: 44, clusterMaxZoom: 15, clusterProperties: { trash: ['+', ['get', 'trash']] } });
          m.addLayer({ id: 'clusters', type: 'circle', source: 'pins', filter: ['has', 'point_count'], paint: {
            'circle-color': ['case', ['>=', ['*', 2, ['get', 'trash']], ['get', 'point_count']], '#F0443A', '#121412'],
            'circle-radius': ['step', ['get', 'point_count'], 18, 10, 22, 50, 28], 'circle-stroke-width': 3, 'circle-stroke-color': '#fff' } });
          m.addLayer({ id: 'cluster-count', type: 'symbol', source: 'pins', filter: ['has', 'point_count'],
            layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } });
          m.addLayer({ id: 'pins', type: 'circle', source: 'pins', filter: ['!', ['has', 'point_count']], paint: {
            'circle-color': ['get', 'color'], 'circle-radius': 15, 'circle-stroke-width': 3, 'circle-stroke-color': '#fff' } });
          m.addLayer({ id: 'pin-icons', type: 'symbol', source: 'pins', filter: ['!', ['has', 'point_count']],
            layout: { 'icon-image': ['get', 'icon'], 'icon-size': 0.72, 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
          m.on('click', 'clusters', async e => {
            const f = e.features?.[0];
            if (!f || f.geometry.type !== 'Point') return;
            const z = await (m.getSource('pins') as GeoJSONSource).getClusterExpansionZoom(f.properties.cluster_id as number);
            m.easeTo({ center: f.geometry.coordinates as [number, number], zoom: Math.min(z, 17) });
          });
          m.on('click', 'pins', e => {
            const f = e.features?.[0];
            if (!f || f.geometry.type !== 'Point') return;
            new maplibregl.Popup({ closeButton: false, offset: 18, className: 'street-popup' }).setLngLat(f.geometry.coordinates as [number, number]).setText(String(f.properties.label)).addTo(m);
          });
          for (const id of ['clusters', 'pins']) {
            m.on('mouseenter', id, () => { m.getCanvas().style.cursor = 'pointer'; });
            m.on('mouseleave', id, () => { m.getCanvas().style.cursor = ''; });
          }
          setReady(true);
        });
      } catch {
        if (!gone) setFailed(true);
      }
    })();
    return () => { gone = true; map.current?.remove(); map.current = null; };
    // The map is made once; pins and outline follow below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (ready) (map.current?.getSource('pins') as GeoJSONSource | undefined)?.setData(collection(pins));
  }, [ready, pins]);
  useEffect(() => {
    if (!ready) return;
    (map.current?.getSource('outline') as GeoJSONSource | undefined)?.setData(outline.length
      ? { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: outline.map(ring => { const c: [number, number][] = [];for (let i = 0; i + 1 < ring.length; i += 2) c.push([ring[i]!, ring[i + 1]!]);return [c]; }) } }
      : { type: 'FeatureCollection', features: [] });
    if (fitOutline && outline.length) {
      const lngs = outline.flatMap(r => r.filter((_, i) => i % 2 === 0)), lats = outline.flatMap(r => r.filter((_, i) => i % 2 === 1));
      map.current?.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 24, duration: 0, maxZoom: 16 });
    }
  }, [ready, outline, fitOutline]);

  return (
    <div className={`street-map ${className}`} role="region" aria-label={label}>
      <div ref={box} className="street-map-canvas"/>
      {failed ? <p className="street-map-failed">Nou pa ka montre kat la kounye a.</p> : null}
    </div>
  );
}
