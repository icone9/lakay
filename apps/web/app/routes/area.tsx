import { useMemo } from 'react';
import { communeBySlug, communeOutline } from '@lakay/db/places';
import { StreetMap } from '../components/street-map';
import { areaBounds, depotSpots, trashSpots } from '../lib/street.server';
import { AreaMap } from '../components/area-map';
import { Link } from 'react-router';
import type { Route } from './+types/area';
import { Arrow, Emoji } from '../components/brand';
import { AppAction, BeforeAfter, CleanupCard, TeamCard } from '../components/directories';
import { formatValue, methods, siteConditions, siteKinds, type Method } from '../lib/areas';
import { areaDetail, areaSites } from '../lib/areas.server';
import { cleanupDirectory, teamDirectory } from '../lib/directories.server';
import { count, isId, pageMeta, pageUrl, when } from '../lib/directories';
import { publicFailure, publicHeaders } from '../lib/directory-loaders.server';
import { providerDirectory } from '../lib/providers.server';
import { providerPageUrl } from '../lib/providers';
import { siteOrigin } from '../lib/site.server';
export { DirectoryError as ErrorBoundary } from '../components/directories';
export const headers = publicHeaders;
/** A list that fails to load is shown as unavailable on its own; the rest of the page still renders. */
async function optional<T>(load: Promise<T>): Promise<T | null> { try { return await load; } catch { return null; } }
export async function loader({ params }: Route.LoaderArgs) {
  if (!params.id || !isId(params.id)) throw new Response('Not found', { status: 404 });
  let area;
  try { area = await areaDetail(params.id); } catch (error) { return publicFailure(error, true); }
  const [album, upcoming, teams, providers, sites] = await Promise.all([
    optional(cleanupDirectory({ communityId: area.id, scope: 'verified' })), optional(cleanupDirectory({ communityId: area.id, scope: 'upcoming' })),
    optional(teamDirectory({ communityId: area.id })), optional(providerDirectory({ communityId: area.id })), optional(areaSites(area.id)),
  ]);
  // The street map: open trash and depo inside the area's box; a map that fails is left out.
  const box = areaBounds(area.id);
  const spots = box ? await optional(Promise.all([trashSpots(box), depotSpots(box)]).then(([t, s]) => [...t, ...s])) : null;
  return { area, album, upcoming, teams, providers, sites, spots, origin: siteOrigin() };
}
export function meta({ loaderData: d }: Route.MetaArgs) { return pageMeta(d ? `${d.area.name} · Zòn` : 'Zòn pa disponib', d ? `Foto anvan/apre, netwayaj, ekip ak konpayi fatra nan ${d.area.name} (${d.area.department}).` : 'Retounen nan klasman an pou wè lòt zòn.', d?.origin ?? null, d ? `/areas/${d.area.id}` : '/ranking', !d); }
const tones: Record<Method, string> = { progress: 'tone-lime', vote: 'tone-cyan', points: 'tone-orange' };
export default function Area({ loaderData: d }: Route.ComponentProps) {
  const a = d.area, outline = useMemo(() => communeOutline(a.id), [a.id]), p = a.progress, photos = d.album?.items.filter(c => c.beforeUrl || c.afterUrl) ?? [];
  const scores: [Method, string, string][] = [
    ['progress', p.score === null ? '—' : `${p.score}`, p.score === null ? 'Poko gen ase done' : 'sou 100'],
    ['vote', a.vote.month === null ? '—' : formatValue('vote', a.vote.month), `sou 5 · ${count(a.vote.monthVoters)} vòt`],
    ['points', count(a.points.month), `pwen · ${count(a.points.contributors)} patisipan`],
  ];
  const ratio = (n: number, of: number) => of ? <span className="signal-bar" aria-hidden="true"><span style={{ width: `${(n / of) * 100}%` }}/></span> : null;
  return <div className="container detail-page area-page">
    <nav className="breadcrumbs" aria-label="Chemen paj la"><Link to="/ranking">← Klasman zòn yo</Link><span>{a.department}</span></nav>
    <header className="area-hero"><div><p className="eyebrow">ZÒN · {a.department}</p><h1>{a.name}</h1>{a.official && a.official !== a.name ? <p className="area-official">{a.official}</p> : null}</div>
      <dl className="team-totals"><div><dt>Netwayaj verifye</dt><dd>{count(a.totals.cleanups)}</dd></div><div><dt>Sak ranmase</dt><dd>{count(a.totals.bags)}</dd></div><div><dt>Ekip</dt><dd>{count(a.totals.teams)}</dd></div><div><dt>Konpayi fatra</dt><dd>{count(a.totals.providers)}</dd></div></dl></header>

    <section className="area-scores" aria-labelledby="scores-title"><h2 id="scores-title" className="eyebrow">30 DÈNYE JOU YO</h2>
      <div className="area-score-grid">{scores.map(([m, value, sub]) => { const r = a.ranks[m];return <article key={m} className={`area-score ${tones[m]}`}><h3>{methods[m].label}</h3><p className="area-score-value">{value}</p><p className="area-score-sub">{sub}</p><Link to={`/ranking${m === 'points' ? '' : `?method=${m}`}`}>{r ? `#${r.place} sou ${r.of}` : 'Poko klase'} <Arrow/></Link></article>; })}</div>
      <div className="area-signals"><h3>Sa ki fè nòt pwogrè a</h3><ul>
        <li><span>Fatra rapòte ki netwaye</span><strong>{p.reported ? `${p.cleaned} / ${p.reported}` : '—'}</strong>{ratio(p.cleaned, p.reported)}</li>
        <li><span>Netwayaj verifye</span><strong>{count(p.verifiedCleanups)}</strong></li>
        <li><span>Fatra ki toujou la</span><strong>{count(p.openReports)}</strong></li>
        <li><span>Depo fatra ki mache</span><strong>{p.activeSites ? `${p.workingSites} / ${p.activeSites}` : '—'}</strong>{ratio(p.workingSites, p.activeSites)}</li>
      </ul></div>
      <aside className="area-vote"><Emoji name="broom"/><div><h3>Ou rete {a.name}?</h3><p>Bay zòn ou yon nòt pwòpte chak semèn nan aplikasyon an. Se sèlman moun ki rete nan zòn nan ki ka vote pou li.</p></div><AppAction path={`communities/${a.id}`} label="Bay nòt nan aplikasyon an"/></aside>
    </section>

    <section className="area-section area-where" aria-labelledby="where-title"><div className="section-heading"><div><p className="eyebrow">SOU KAT LA</p><h2 id="where-title">Kote {a.name} ye</h2></div><Link className="text-link" to="/ranking">Kat klasman an <Arrow/></Link></div>
      <AreaMap areaId={a.id} name={a.name}/>
    </section>

    {d.spots ? <section className="area-section" aria-labelledby="street-title"><div className="section-heading"><div><p className="eyebrow">NAN LARI YO</p><h2 id="street-title">Fatra ak depo sou kat la</h2></div></div>
      <StreetMap center={communeBySlug(a.id) ?? { lat: 18.54, lng: -72.34 }} zoom={13} pins={d.spots} outline={outline} fitOutline label={`Kat lari ${a.name}: fatra ki rapòte ak depo fatra yo.`}/>
      <ul className="street-legend"><li><i style={{ background: '#F0443A' }}/>Fatra rapòte</li><li><i style={{ background: '#FF8A1F' }}/>Netwayaj planifye</li><li><i style={{ background: '#22A45D' }}/>Depo ki mache</li><li><i style={{ background: '#7C5CFF' }}/>Depo plen oswa fèmen</li><li><i style={{ background: '#A3A69F' }}/>Depo pwopoze</li></ul>
      {d.spots.length === 0 ? <p className="results-note">Pa gen fatra louvri ni depo anrejistre nan zòn sa a.</p> : null}
    </section> : null}

    <section className="area-section" aria-labelledby="album-title"><div className="section-heading"><div><p className="eyebrow">ANVAN. APRE.</p><h2 id="album-title">Albòm foto</h2></div>{photos.length ? <Link className="text-link" to={pageUrl('/impact', { communityId: a.id })}>Tout foto yo <Arrow/></Link> : null}</div>
      {!d.album ? <p className="results-note">Nou pa ka chaje foto yo kounye a.</p> : photos.length ? <div className="area-album">{photos.map(c => <figure key={c.id}><BeforeAfter cleanup={c} compact/><figcaption><Link to={`/cleanup/${c.id}`}>{c.title}</Link><span>{c.verifiedAt ? when(c.verifiedAt, true) : ''}{c.bagsCollected !== null ? ` · ${count(c.bagsCollected)} sak` : ''}</span></figcaption></figure>)}</div> : <p className="results-note">Poko gen netwayaj verifye ak foto nan zòn sa a.</p>}
    </section>

    <section className="area-section" aria-labelledby="upcoming-title"><div className="section-heading"><div><p className="eyebrow">VIN METE MEN</p><h2 id="upcoming-title">Netwayaj k ap vini</h2></div><Link className="text-link" to={pageUrl('/cleanups', { communityId: a.id })}>Tout netwayaj yo <Arrow/></Link></div>
      {!d.upcoming ? <p className="results-note">Nou pa ka chaje netwayaj yo kounye a.</p> : d.upcoming.items.length ? <div className="directory-grid">{d.upcoming.items.slice(0, 6).map(c => <CleanupCard key={c.id} cleanup={c}/>)}</div> : <p className="results-note">Pa gen netwayaj ki planifye la a kounye a. Ou ka òganize youn nan aplikasyon an.</p>}
    </section>

    <section className="area-section" aria-labelledby="teams-title"><div className="section-heading"><div><p className="eyebrow">VWAZEN K AP AJI</p><h2 id="teams-title">Ekip nan zòn nan</h2></div><Link className="text-link" to={pageUrl('/teams', { communityId: a.id })}>Tout ekip yo <Arrow/></Link></div>
      {!d.teams ? <p className="results-note">Nou pa ka chaje ekip yo kounye a.</p> : d.teams.items.length ? <div className="directory-grid team-grid">{d.teams.items.slice(0, 6).map((t, i) => <TeamCard key={t.id} team={t} index={i}/>)}</div> : <p className="results-note">Poko gen ekip nan zòn sa a.</p>}
    </section>

    <div className="area-split">
      <section className="area-section" aria-labelledby="providers-title"><div className="section-heading"><div><p className="eyebrow">KOLEKSYON LAKAY</p><h2 id="providers-title">Konpayi fatra</h2></div></div>
        {!d.providers ? <p className="results-note">Nou pa ka chaje konpayi yo kounye a.</p> : d.providers.items.length ? <ul className="area-list">{d.providers.items.map(c => <li key={c.id}><Emoji name="delivery-truck"/><div><Link to={`/providers/${c.id}`}>{c.name}</Link><p>{c.serviceAreas.find(s => s.communityId === a.id)?.details || c.description}</p></div></li>)}</ul> : <p className="results-note">Poko gen konpayi apwouve pou zòn sa a.</p>}
        {d.providers?.items.length ? <Link className="text-link" to={providerPageUrl({ communityId: a.id })}>Konpare plan yo <Arrow/></Link> : null}
      </section>
      <section className="area-section" aria-labelledby="sites-title"><div className="section-heading"><div><p className="eyebrow">KOTE FATRA A ALE</p><h2 id="sites-title">Depo fatra</h2></div></div>
        {!d.sites ? <p className="results-note">Nou pa ka chaje depo yo kounye a.</p> : d.sites.length ? <ul className="area-list">{d.sites.map(s => <li key={s.id}><Emoji name="wastebasket"/><div><strong>{s.name}{s.verified ? ' ✓' : ''}</strong><p>{siteKinds[s.kind]} · {s.stage === 'proposed' ? 'Pwopoze' : siteConditions[s.condition]}</p></div><span className={`site-state state-${s.stage === 'proposed' ? 'proposed' : s.condition}`}>{s.stage === 'proposed' ? 'Pwopoze' : siteConditions[s.condition]}</span></li>)}</ul> : <p className="results-note">Poko gen depo fatra anrejistre nan zòn sa a.</p>}
      </section>
    </div>
    <Link className="text-link" to="/ranking">← Gade lòt zòn yo</Link>
  </div>;
}
