import { pageMeta } from '../lib/directories';
import { Link, useNavigation } from 'react-router';
import type { Route } from './+types/team';
import { AppAction, CleanupCard, DirectoryIssue, EmptyDirectory, Pager } from '../components/directories';
import { cleanupDirectory, teamDetail } from '../lib/directories.server';
import { count, isId, pageUrl, readFilters, type Cursor } from '../lib/directories';
import { failedList, publicFailure, publicHeaders, unavailable } from '../lib/directory-loaders.server';
import { siteOrigin } from '../lib/site.server';
export { DirectoryError as ErrorBoundary } from '../components/directories';
export const headers = publicHeaders;
export async function loader({ params, request }: Route.LoaderArgs) {
  if (!params.id || !isId(params.id)) throw new Response('Not found', { status: 404 });
  const filters = readFilters(request.url);
  let team;
  try { team = await teamDetail(params.id); } catch (error) { return publicFailure(error, true); }
  const base = { team, scope: filters.scope, cursor: filters.cursor as Cursor | undefined, origin: siteOrigin() };
  try { return { ...base, ...await cleanupDirectory({ teamId: team.id, scope: filters.scope, cursor: base.cursor }), issue: null }; }
  catch (error) { return unavailable({ ...base, items: [], nextCursor: null, issue: failedList(error) }); }
}
export function meta({ loaderData: d }: Route.MetaArgs) { return pageMeta(d?.team.name ?? 'Ekip pa disponib', d ? `Ekip katye nan ${d.team.communityName}. Dekouvri netwayaj ekip la sou Lakay.` : 'Retounen nan lis la pou dekouvri lòt ekip.', d?.origin ?? null, d ? `/teams/${d.team.id}` : '/teams', !d || !!d.issue || !!d.cursor); }
export default function Team({ loaderData: d }: Route.ComponentProps) {
  const t = d.team, navigation = useNavigation(), path = `/teams/${t.id}`;
  return <div className="container detail-page team-detail"><nav className="breadcrumbs" aria-label="Chemen paj la"><Link to="/teams">← Ekip katye yo</Link><span>{t.communityName}</span></nav>
    <header className="team-profile"><div className="team-profile-avatar" aria-hidden="true">{t.name.slice(0, 1).toLocaleUpperCase('fr-HT')}</div><div><p className="eyebrow">EKIP KATYE · {t.communityName}</p><h1>{t.name}</h1><p>Responsab: {t.ownerName}</p></div></header>
    <div className="team-overview"><section><h2>Moun pa nou.<br/>Katye pa nou.</h2><p className="user-description">{t.description || 'Yon ekip vwazen k ap mete men pou pran swen katye a.'}</p><dl className="team-totals"><div><dt>Manm nan ekip la</dt><dd>{count(t.members)}</dd></div><div><dt>Netwayaj verifye</dt><dd>{count(t.verified)}</dd></div><div><dt>Sak ranmase</dt><dd>{count(t.bags)}</dd></div></dl></section><aside className="team-join"><h2>Gen plas pou ou.</h2><p>Fè ekip ak vwazen ou epi kontinye chanjman an.</p><AppAction path={`teams/${t.id}`} label="Antre nan ekip la nan aplikasyon"/><p className="small-note">Antre nan ekip la pa enskri ou nan tout netwayaj li yo. Chwazi chak aktivite ou vle patisipe ladan l apa.</p></aside></div>
    <section className="team-events" aria-labelledby="team-events-title" aria-busy={navigation.state !== 'idle'}><div className="section-heading"><div><p className="eyebrow">SE ANSANM NOU PI FÒ.</p><h2 id="team-events-title">Netwayaj ekip la</h2></div><nav className="directory-tabs" aria-label="Netwayaj ekip la"><Link aria-current={d.scope === 'upcoming' ? 'page' : undefined} to={pageUrl(path, { scope: 'upcoming' })}>K ap vini / an kou</Link><Link aria-current={d.scope === 'verified' ? 'page' : undefined} to={pageUrl(path, { scope: 'verified' })}>Travay verifye</Link></nav></div>
      {d.issue ? <DirectoryIssue kind={d.issue} retry={pageUrl(path, { scope: d.scope })}/> : <><p className="results-note" role="status">{d.items.length} netwayaj sou paj sa a · Lè Ayiti</p>{d.items.length ? <div className="directory-grid">{d.items.map(c => <CleanupCard key={c.id} cleanup={c}/>)}</div> : <EmptyDirectory title={d.scope === 'verified' ? 'Pa gen netwayaj verifye nan lis sa a ankò.' : 'Pa gen nouvo netwayaj nan lis sa a pou kounye a.'}>Retounen pita pou wè pwochen aktivite ekip la.</EmptyDirectory>}<Pager path={path} scope={d.scope} nextCursor={d.nextCursor} hasCursor={!!d.cursor}/></>}
    </section><Link className="text-link" to="/teams">← Dekouvri lòt ekip</Link>
  </div>;
}
