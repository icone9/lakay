import { Link, useNavigation } from 'react-router';
import type { Route } from './+types/impact';
import { Arrow } from '../components/brand';
import { CleanupCard, CommuneFilter, DirectoryIssue, EmptyDirectory, Pager } from '../components/directories';
import { cleanupDirectory, communities } from '../lib/directories.server';
import { count, pageMeta, readFilters, type Cursor } from '../lib/directories';
import { failedList, publicHeaders, unavailable } from '../lib/directory-loaders.server';
import { publicImpact, siteOrigin } from '../lib/site.server';
export { DirectoryError as ErrorBoundary } from '../components/directories';
export const headers = publicHeaders;
export async function loader({ request }: Route.LoaderArgs) {
  const filters = readFilters(request.url), base = { communityId: filters.communityId, cursor: filters.cursor as Cursor | undefined, origin: siteOrigin() };
  const [impact, gallery] = await Promise.all([publicImpact(), (async () => {
    try { const [page, places] = await Promise.all([cleanupDirectory({ communityId: base.communityId, cursor: base.cursor, scope: 'verified' }), communities()]);
      if (base.communityId && !places.some(c => c.id === base.communityId)) throw new Response('Komin sa a pa valab.', { status: 400 });
      return { ...page, communities: places, issue: null };
    } catch (error) { if (error instanceof Response) throw error;return { items: [], nextCursor: null, communities: [], issue: failedList(error) }; }
  })()]);
  const result = { ...base, ...gallery, impact };
  return impact.status !== 'ready' || gallery.issue ? unavailable(result) : result;
}
export function meta({ loaderData: d }: Route.MetaArgs) { return pageMeta('Sa nou fè ansanm', 'Netwayaj verifye, foto anvan ak apre, ak rezilta kominote Lakay yo nan tout Ayiti.', d?.origin ?? null, '/impact', !d || !!d.issue || d.impact.status !== 'ready' || !!d.cursor); }
export default function Impact({ loaderData: d }: Route.ComponentProps) {
  const navigation = useNavigation();
  return <div className="container directory-page"><header className="directory-heading"><div><p className="eyebrow">TRAVAY KI FÈT. PRÈV KI LA.</p><h1>Sa nou fè.<br/><span className="purple-text">Ansanm.</span></h1></div><p>Chak katye gen yon istwa. Isit la, nou montre netwayaj ki verifye yo ak chanjman moun yo fè ansanm.</p></header>
    <section className="public-impact-totals" aria-labelledby="national-totals"><h2 id="national-totals">Rezilta nan tout Ayiti</h2><p>Chif sa yo kouvri tout komin yo. Filtè ki anba a chanje galri a sèlman.</p>{d.impact.status === 'ready' ? <div className="impact-stats">{([['Netwayaj verifye',d.impact.summary.cleanups],['Sak ranmase',d.impact.summary.bags],['Moun diferan ki patisipe',d.impact.summary.people],['Komin',d.impact.summary.communes],['Kote siyale ki vin pwòp',d.impact.summary.hotspotsCleaned]] as const).map(([label,value]) => <div key={label}><strong>{count(value)}</strong><span>{label}</span></div>)}</div> : <DirectoryIssue kind={d.impact.status} retry="/impact"/>}</section>
    <aside className="impact-method"><p className="eyebrow">KIJAN NOU KONTE?</p><h2>Se verifikasyon ki fè diferans lan.</h2><p>Netwayaj ak sak yo konte apre verifikasyon. Kantite moun nan chif nasyonal la konte chak moun yon sèl fwa atravè travay verifye yo, selon prezans konfime oswa wòl òganizatè yo. Yon enskripsyon poukont li pa konte kòm prezans.</p><p>Foto yo montre prèv travay ki verifye yo. Yon kote ki vin pwòp ka sal ankò; rezilta sa yo pa garanti eta kote a jodi a.</p></aside>
    <section className="impact-gallery" aria-labelledby="gallery-title" aria-busy={navigation.state !== 'idle'}><div className="section-heading"><div><p className="eyebrow">ANVAN. APRE. ANSANM.</p><h2 id="gallery-title">Chanjman nan katye yo</h2></div><Link className="text-link" to="/cleanups">Jwenn pwochen netwayaj la <Arrow/></Link></div><div className="directory-toolbar"><p className="toolbar-intro">Dènye travay verifye yo an premye.</p>{!d.issue ? <CommuneFilter communities={d.communities} communityId={d.communityId} action="/impact"/> : null}</div>
      {d.issue ? <DirectoryIssue kind={d.issue} retry="/impact"/> : <><p className="results-note" role="status">{d.items.length} netwayaj verifye sou paj sa a</p>{d.items.length ? <div className="directory-grid">{d.items.map(c => <CleanupCard key={c.id} cleanup={c}/>)}</div> : <EmptyDirectory title="Pa gen travay verifye nan lis sa a ankò.">Eseye yon lòt komin oswa retounen pita pou wè rezilta yo.</EmptyDirectory>}<Pager path="/impact" communityId={d.communityId} nextCursor={d.nextCursor} hasCursor={!!d.cursor}/></>}
    </section>
  </div>;
}
