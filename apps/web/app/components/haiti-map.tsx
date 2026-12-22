import type { Department } from '@lakay/db/communities';
import {
  communeShape,
  communeShapes,
  departmentLabels,
  departmentShape,
  departmentShapes,
  frameFor,
  LINE,
  MAP_CREDIT,
  MAP_HEIGHT,
  MAP_WIDTH,
  mapView,
  placeAt,
  placeLabels,
  type PlaceLabel,
} from '@lakay/db/haiti-map';
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';

export type HaitiMapProps = {
  /** A commune's fill; none is the plain land colour. */
  colorOf?: (slug: string) => string | undefined;
  /** Lit, and the department it is in is shown first. */
  selected?: string | null;
  /** A commune was clicked, in the department being shown. */
  onSelect?: (slug: string) => void;
  /** The department shown first when nothing is selected; it follows when it changes. */
  startIn?: Department | null;
  /** Width over height of the box; default the country's own shape. */
  aspect?: number;
  names?: boolean;
  /** What the map shows, for screen readers. A list beside it has the same places. */
  label: string;
  className?: string;
};

const NAME_SIZES = [13, 11.5, 10];
const DEPARTMENT_SIZE = 13;
/** Rendered width before the page measures it: names are placed again once it has. */
const GUESS = 640;

/**
 * Haiti drawn by us, as in the app: the whole country, then a department, then its
 * communes. No map service is called. Click a department to open it, then a commune.
 */
export function HaitiMap({ colorOf, selected = null, onSelect, startIn = null, aspect, names = true, label, className = '' }: HaitiMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(GUESS);
  const chosen = communeShape(selected);
  const [department, setDepartment] = useState<Department | null>(chosen?.department ?? startIn);
  useEffect(() => {
    if (!chosen && startIn) setDepartment(startIn);
    // Only when the department to start in changes (a new ranking), not on every selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startIn]);
  useEffect(() => {
    if (chosen) setDepartment(chosen.department);
  }, [chosen]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const seen = new ResizeObserver(([entry]) => entry && setWidth(Math.round(entry.contentRect.width)));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  const ratio = aspect ?? MAP_WIDTH / MAP_HEIGHT;
  const frame = useMemo(() => frameFor(ratio * 1000, 1000), [ratio]);
  const dep = departmentShape(department);
  const view = useMemo(() => mapView(dep, chosen?.department === dep?.name ? chosen : null, frame), [dep, chosen, frame]);
  const unit = width / frame.width;
  const labels: PlaceLabel[] = useMemo(() => {
    if (!names) return [];
    if (!dep) return departmentLabels(view, DEPARTMENT_SIZE / unit);
    return placeLabels(dep.communes, view, NAME_SIZES.map((px) => px / unit), {
      frame,
      avoid: [{ left: 0, top: 0, right: 130 / unit, bottom: 52 / unit }],
    });
  }, [names, dep, view, unit, frame]);

  const onClick = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * frame.width;
    const y = ((e.clientY - rect.top) / rect.height) * frame.height;
    const hit = placeAt(communeShapes, view, x, y, 10 / unit);
    if (!hit) return;
    if (!dep || hit.department !== dep.name) setDepartment(hit.department);
    else onSelect?.(hit.id);
  };

  const stroke = 1 / unit / view.scale;
  return (
    <figure className={`haiti-map ${className}`}>
      <div ref={box} className="haiti-map-box" style={{ aspectRatio: String(ratio) }}>
        <svg viewBox={`0 0 ${frame.width} ${frame.height}`} role="img" aria-label={label} onClick={onClick}>
          <g className="haiti-map-view" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
            {communeShapes.map((s) => (
              <path
                key={s.id}
                d={s.d}
                className={dep && s.department !== dep.name ? 'is-away' : undefined}
                style={{ fill: colorOf?.(s.id) ?? undefined, strokeWidth: stroke * 0.8 }}
              >
                <title>{s.name}</title>
              </path>
            ))}
            {departmentShapes.map((d) => (
              <path key={d.name} d={d.border} className="haiti-map-border" style={{ strokeWidth: stroke * 1.3 }} />
            ))}
            {chosen ? <path d={chosen.d} className="haiti-map-chosen" style={{ strokeWidth: stroke * 2.5 }} /> : null}
          </g>
          <g aria-hidden="true" className="haiti-map-names">
            {labels.map((l) => (
              <text key={l.shape.id} x={l.x} y={l.y + l.size * 0.35} fontSize={l.size} className={l.shape.id === selected ? 'is-chosen' : undefined}>
                {l.lines.map((line, i) => (
                  <tspan key={i} x={l.x} dy={i ? l.size * LINE : 0}>
                    {line}
                  </tspan>
                ))}
              </text>
            ))}
          </g>
        </svg>
        {dep ? (
          <button type="button" className="haiti-map-back" onClick={() => setDepartment(null)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
            Tout Ayiti
          </button>
        ) : null}
      </div>
      <figcaption>{MAP_CREDIT}</figcaption>
    </figure>
  );
}
