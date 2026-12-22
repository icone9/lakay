import { communeOutline } from '@lakay/db/places';
import { useMemo } from 'react';
import { StreetMap } from '../components/street-map';
import type { StreetPin } from '../lib/street';
import { pageMeta } from '../lib/directories';
import { Link } from 'react-router';
import type { Route } from './+types/cleanup';
import { AppAction, BeforeAfter, CleanupStatus } from '../components/directories';
import { Arrow, Emoji } from '../components/brand';
import { cleanupDetail } from '../lib/directories.server';
import { count, isId, when } from '../lib/directories';
import { publicFailure, publicHeaders } from '../lib/directory-loaders.server';
import { siteOrigin } from '../lib/site.server';
export { DirectoryError as ErrorBoundary } from '../components/directories';
export const headers = publicHeaders;
export async function loader({ params }: Route.LoaderArgs) {
  if (!params.id || !isId(params.id)) throw new Response('Not found', { status: 404 });
  try { return { cleanup: await cleanupDetail(params.id), origin: siteOrigin() }; }
  catch (error) { return publicFailure(error, true); }
}
export function meta({ loaderData: d }: Route.MetaArgs) { return pageMeta(d?.cleanup.title ?? 'Netwayaj pa disponib', d ? `${d.cleanup.communityName ?? 'Ayiti'} · ${when(d.cleanup.startsAt)} · Gade detay netwayaj la sou Lakay.` : 'Retounen nan lis la pou dekouvri lòt netwayaj.', d?.origin ?? null, d ? `/cleanup/${d.cleanup.id}` : '/cleanups', !d); }
const explanations = {
  planned: 'Netwayaj sa a pwograme. Ouvri aplikasyon an pou enskri epi jwenn dènye enfòmasyon yo.',
  active: 'Moun yo ap mete men kounye a. Ouvri aplikasyon an pou wè kijan ou ka patisipe.',
  submitted: 'Prèv travay la soumèt. Li ap tann verifikasyon; li poko konte nan rezilta verifye yo.',
  verified: 'Travay sa a verifye. Foto yo ak rezilta yo montre sa kominote a fè ansanm.',
  cancelled: 'Netwayaj sa a anile. Pa deplase sou baz ansyen envitasyon an; chwazi yon lòt aktivite.',
  rejected: 'Travay sa a pa verifye. Li pa konte nan rezilta verifye kominote a.',
} as const;
export default function Cleanup({ loaderData: { cleanup: c } }: Route.ComponentProps) {
  const done = c.status === 'verified', open = c.status === 'active' || c.status === 'planned' && c.startsAt > Date.now();
  const map = `https://www.openstreetmap.org/?mlat=${c.lat}&mlon=${c.lng}#map=17/${c.lat}/${c.lng}`;
  const outline = useMemo(() => communeOutline(c.communityId), [c.communityId]);
  const meeting = useMemo<StreetPin[]>(() => [{ id: 'meeting', lat: c.lat, lng: c.lng, color: '#121412', icon: 'users', label: `Pwen rankont · ${c.title}` }], [c.lat, c.lng, c.title]);
  return <div className="container detail-page"><nav className="breadcrumbs" aria-label="Chemen paj la"><Link to="/cleanups">← Netwayaj yo</Link>{c.teamId && c.teamName ? <Link to={`/teams/${c.teamId}`}>{c.teamName} ↗</Link> : null}</nav>
    <header className="detail-heading"><CleanupStatus status={c.status}/><h1>{c.title}</h1><p>{c.communityName ?? 'Ayiti'} · Òganize pa {c.organizerName}</p></header>
    <div className={`event-notice notice-${c.status}`}>{explanations[c.status]}</div>
    {done ? <BeforeAfter cleanup={c}/> : <div className="event-banner"><Emoji name={c.status === 'cancelled' || c.status === 'rejected' ? 'house' : 'broom'}/><p>{c.status === 'cancelled' ? 'Gen lòt okazyon pou nou mete men.' : c.status === 'submitted' || c.status === 'rejected' ? 'Se verifikasyon ki fè diferans lan.' : 'Yon ti tan. Yon kout men. Yon gwo diferans.'}</p><span aria-hidden="true">✳</span></div>}
    <div className="detail-columns"><section className="detail-story"><p className="eyebrow">MISYON AN</p><h2>{done ? 'Men sa nou fè ansanm.' : 'Pou yon katye pi pwòp.'}</h2><p className="user-description">{c.description || 'Yon okazyon pou vwazen mete men ansanm epi pran swen katye a.'}</p>
      {done ? <div className="result-totals"><div><strong>{c.bagsCollected === null ? '—' : count(c.bagsCollected)}</strong><span>Sak ranmase</span></div><div><strong>{count(c.participants)}</strong><span>Moun ki te la</span></div></div> : <p className="attendance-note">{count(c.participants)} moun enskri. Enskripsyon pa yon konfimasyon prezans.</p>}
      {done && c.verifiedAt ? <p className="small-note">Verifye {when(c.verifiedAt)} · Lè Ayiti</p> : null}
      {c.teamId && c.teamName ? <div className="linked-team"><p className="eyebrow">EKIP KI METE MEN AN</p><Link to={`/teams/${c.teamId}`}>{c.teamName}<Arrow diagonal/></Link></div> : null}
    </section><aside className="event-info"><h2>Randevou katye a</h2><dl><div><dt>Ki lè?</dt><dd><time dateTime={new Date(c.startsAt).toISOString()}>{when(c.startsAt)}</time><span>Lè Ayiti</span></dd></div><div><dt>Ki kote?</dt><dd>{c.communityName ?? 'Ayiti'}<a className="text-link" href={map} target="_blank" rel="noopener noreferrer">Gade pwen rankont la <Arrow diagonal/></a></dd></div></dl><AppAction path={`cleanup/${c.id}`} label={open ? 'Patisipe nan aplikasyon an' : 'Gade nan aplikasyon an'}/></aside></div>
    <section className="event-map" aria-labelledby="meet-title"><p className="eyebrow">SOU KAT LA</p><h2 id="meet-title">Pwen rankont la</h2>
      <StreetMap center={c} zoom={16} pins={meeting} outline={outline} label={`Kat ki montre pwen rankont netwayaj la nan ${c.communityName ?? 'Ayiti'}.`}/>
    </section>
    <div className="detail-back"><Link className="text-link" to="/cleanups">← Dekouvri lòt netwayaj</Link></div>
  </div>;
}
