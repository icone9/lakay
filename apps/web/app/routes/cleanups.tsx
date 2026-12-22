import { GuideSteps } from '../components/sections';
import { pageMeta } from '../lib/directories';
import { Link, useNavigation } from 'react-router';
import type { Route } from './+types/cleanups';
import { CleanupCard, CommuneFilter, DirectoryIssue, EmptyDirectory, Pager } from '../components/directories';
import { cleanupDirectory, communities } from '../lib/directories.server';
import { pageUrl, readFilters, type Cursor } from '../lib/directories';
import { failedList, publicHeaders, unavailable } from '../lib/directory-loaders.server';
import { siteOrigin } from '../lib/site.server';
export { DirectoryError as ErrorBoundary } from '../components/directories';
export const headers = publicHeaders;
export async function loader({ request }: Route.LoaderArgs) {
  const filters = readFilters(request.url), base = { ...filters, cursor: filters.cursor as Cursor | undefined, origin: siteOrigin() };
  try {
    const [page, places] = await Promise.all([cleanupDirectory({ ...filters, cursor: filters.cursor as Cursor | undefined }), communities()]);
    if (filters.communityId && !places.some(c => c.id === filters.communityId)) throw new Response('Komin sa a pa valab.', { status: 400 });
    return { ...base, ...page, communities: places, issue: null };
  } catch (error) {
    if (error instanceof Response) throw error;
    return unavailable({ ...base, items: [], nextCursor: null, communities: [], issue: failedList(error) });
  }
}
export function meta({ loaderData: d }: Route.MetaArgs) { return pageMeta('Netwayaj nan katye nou', 'Jwenn yon netwayaj nan komin ou, oswa gade travay ki deja verifye yo.', d?.origin ?? null, '/cleanups', !d || !!d.issue || !!d.cursor); }
export default function Cleanups({ loaderData: d }: Route.ComponentProps) {
  const navigation = useNavigation();
  return <div className="container directory-page"><header className="directory-heading"><div><p className="eyebrow">YON KOUT MEN KA FÈ DIFERANS.</p><h1>Ann mete men.<br/><span className="purple-text">Katye pa katye.</span></h1></div><p>Jwenn kote nou pral rankontre, epi wè sa nou deja fè ansanm. Ou ka li tout detay yo san kont.</p></header>
    <div className="directory-toolbar"><nav className="directory-tabs" aria-label="Kalite netwayaj"><Link aria-current={d.scope === 'upcoming' ? 'page' : undefined} to={pageUrl('/cleanups', { communityId: d.communityId, scope: 'upcoming' })}>K ap vini / an kou</Link><Link aria-current={d.scope === 'verified' ? 'page' : undefined} to={pageUrl('/cleanups', { communityId: d.communityId, scope: 'verified' })}>Travay verifye</Link></nav>{!d.issue ? <CommuneFilter communities={d.communities} communityId={d.communityId} scope={d.scope} action="/cleanups"/> : null}</div>
    <section aria-label="Rezilta netwayaj yo" aria-busy={navigation.state !== 'idle'}>
      {d.issue ? <DirectoryIssue kind={d.issue} retry={pageUrl('/cleanups', { communityId: d.communityId, scope: d.scope })}/> : <><p className="results-note" role="status">{d.items.length} netwayaj sou paj sa a · {d.scope === 'verified' ? 'Dènye verifikasyon yo an premye' : 'Dat ki pi pre yo an premye'} · Lè Ayiti</p>{d.items.length ? <div className="directory-grid">{d.items.map(c => <CleanupCard key={c.id} cleanup={c}/>)}</div> : <EmptyDirectory title={d.cursor ? 'Pa gen lòt netwayaj sou paj sa a.' : 'Pa gen netwayaj nan lis sa a pou kounye a.'}>Eseye yon lòt komin oswa yon lòt kategori. Nou pa konte aktivite ki poko verifye kòm travay ki fini.</EmptyDirectory>}<Pager path="/cleanups" communityId={d.communityId} scope={d.scope} nextCursor={d.nextCursor} hasCursor={!!d.cursor}/></>}
    </section>
    <GuideSteps id="organize-title" eyebrow="OU VLE ÒGANIZE YOUN?" title="Kijan pou w òganize yon netwayaj." intro="Ou pa bezwen yon gwo ekip pou kòmanse. Ou bezwen yon kote, yon dat, ak kèk vwazen." action={{ to: '/download', label: 'Kòmanse nan aplikasyon an' }} steps={[
      { emoji: 'world-map', title: 'Chwazi kote a', text: 'Sèvi ak yon kote ki siyale deja sou kat la, oswa siyale l ou menm ak yon foto.' },
      { emoji: 'calendar', title: 'Fikse yon dat', text: 'Mete lè rankont lan ak sa moun dwe pote. Vwazen ki swiv kote a ap resevwa yon notifikasyon.' },
      { emoji: 'camera', title: 'Pran foto yo', text: 'Foto anvan an, foto apre a, ak kantite sak nou ranmase.' },
      { emoji: 'check-mark-button', title: 'Fè l verifye', text: 'Moun ki te la konfime prezans yo. Lè sa a travay la konte nan enpak katye a.' },
    ]}/>
  </div>;
}
