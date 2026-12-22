import { rankColors, rankLegend, WAITING_COLOR, type RankMethod } from '@lakay/db/area-colors';
import { busiestDepartment, neighboursOf } from '@lakay/db/haiti-map';
import { communeBySlug } from '@lakay/db/places';
import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import { HaitiMap } from './haiti-map';

type Ranked = { communityId: string; value: number };

/** The ranking coloured on the map of Haiti; a commune opens its area page. */
export function RankingMap({ method, items, waiting }: { method: RankMethod; items: readonly Ranked[]; waiting: readonly string[] }) {
  const navigate = useNavigate();
  const colors = useMemo(() => rankColors(method, items, waiting), [method, items, waiting]);
  const { colors: scale, low, high } = rankLegend(method);
  return (
    <div className="ranking-map">
      <HaitiMap
        label="Kat Ayiti ak koulè klasman chak zòn. Lis la bò kote a gen menm zòn yo."
        colorOf={slug => colors.get(slug)}
        onSelect={slug => navigate(`/areas/${slug}`)}
        startIn={communeBySlug(items[0]?.communityId)?.department ?? null}
        aspect={1.15}
      />
      <div className="map-legend">
        <span className="map-legend-scale">
          <small>{low}</small>
          <span aria-hidden="true">{scale.map(c => <i key={c} style={{ background: c }}/>)}</span>
          <small>{high}</small>
        </span>
        <span className="map-legend-swatch"><i style={{ background: WAITING_COLOR }}/>Poko ase done</span>
        <span className="map-legend-swatch"><i style={{ background: '#fff' }}/>Pa gen aktivite</span>
      </div>
      <p className="map-hint">Klike sou yon depatman, epi sou yon komin pou louvri paj li.</p>
    </div>
  );
}

/** Where an area is: its commune outlined, and the areas around it as links. */
export function AreaMap({ areaId, name }: { areaId: string; name: string }) {
  const navigate = useNavigate();
  const around = neighboursOf(areaId);
  return (
    <div className="area-where-grid">
      <HaitiMap
        label={`Kat ki montre kote ${name} ye nan depatman li.`}
        selected={areaId}
        onSelect={slug => { if (slug !== areaId) navigate(`/areas/${slug}`); }}
        aspect={1.5}
      />
      {around.length ? <nav aria-labelledby="around-title" className="area-around">
        <h3 id="around-title">Zòn vwazen yo</h3>
        <ul>{around.map(s => <li key={s.id}><Link to={`/areas/${s.id}`}><span>{s.name}</span><small>{s.department}</small></Link></li>)}</ul>
      </nav> : null}
    </div>
  );
}

/** Where a collection company works: its communes filled; one opens that area. */
export function ServiceMap({ areaIds, name }: { areaIds: readonly string[]; name: string }) {
  const navigate = useNavigate();
  const served = new Set(areaIds);
  return (
    <HaitiMap
      label={`Kat zòn kote ${name} bay sèvis. Lis la anba a gen menm zòn yo.`}
      colorOf={slug => (served.has(slug) ? '#C6F135' : undefined)}
      startIn={busiestDepartment(areaIds)}
      onSelect={slug => navigate(`/areas/${slug}`)}
      aspect={1.4}
    />
  );
}
