import { GuideSteps } from '../components/sections';
import { pageMeta } from '../lib/directories';
import { useNavigation } from 'react-router';
import type { Route } from './+types/teams';
import { CommuneFilter, DirectoryIssue, EmptyDirectory, Pager, TeamCard } from '../components/directories';
import { communities, teamDirectory } from '../lib/directories.server';
import { pageUrl, readFilters, type TeamCursor } from '../lib/directories';
import { failedList, publicHeaders, unavailable } from '../lib/directory-loaders.server';
import { siteOrigin } from '../lib/site.server';
export { DirectoryError as ErrorBoundary } from '../components/directories';
export const headers = publicHeaders;
export async function loader({ request }: Route.LoaderArgs) {
  const filters = readFilters(request.url, true), base = { communityId: filters.communityId, cursor: filters.cursor as TeamCursor | undefined, origin: siteOrigin() };
  try {
    const [page, places] = await Promise.all([teamDirectory({ communityId: base.communityId, cursor: base.cursor }), communities()]);
    if (base.communityId && !places.some(c => c.id === base.communityId)) throw new Response('Komin sa a pa valab.', { status: 400 });
    return { ...base, ...page, communities: places, issue: null };
  } catch (error) {
    if (error instanceof Response) throw error;
    return unavailable({ ...base, items: [], nextCursor: null, communities: [], issue: failedList(error) });
  }
}
export function meta({ loaderData: d }: Route.MetaArgs) { return pageMeta('Ekip katye yo', 'Dekouvri ekip vwazen k ap òganize netwayaj nan komin yo.', d?.origin ?? null, '/teams', !d || !!d.issue || !!d.cursor); }
export default function Teams({ loaderData: d }: Route.ComponentProps) {
  const navigation = useNavigation();
  return <div className="container directory-page"><header className="directory-heading"><div><p className="eyebrow">VWAZEN JODI A. EKIP DEMEN.</p><h1>Jwenn moun<br/><span className="purple-text">pa ou.</span></h1></div><p>Se pi fasil lè nou ansanm. Dekouvri ekip ki pran swen katye yo, epi gade travay yo deja fè.</p></header>
    <div className="directory-toolbar"><p className="toolbar-intro">Chak ekip gen yon katye, yon istwa, ak moun k ap mete men.</p>{!d.issue ? <CommuneFilter communities={d.communities} communityId={d.communityId} action="/teams"/> : null}</div>
    <section aria-label="Rezilta ekip yo" aria-busy={navigation.state !== 'idle'}>{d.issue ? <DirectoryIssue kind={d.issue} retry={pageUrl('/teams', { communityId: d.communityId })}/> : <><p className="results-note" role="status">{d.items.length} ekip sou paj sa a · Dènye ekip ki kreye yo an premye</p>{d.items.length ? <div className="directory-grid team-grid">{d.items.map((team, index) => <TeamCard key={team.id} team={team} index={index}/>)}</div> : <EmptyDirectory title={d.cursor ? 'Pa gen lòt ekip sou paj sa a.' : 'Pa gen ekip nan komin sa a pou kounye a.'}>Chwazi yon lòt komin, oswa ouvri aplikasyon Lakay pou kòmanse yon ekip ak vwazen ou.</EmptyDirectory>}<Pager path="/teams" communityId={d.communityId} nextCursor={d.nextCursor} hasCursor={!!d.cursor}/></>}</section>
    <GuideSteps id="why-team-title" eyebrow="POUKISA FÈ YON EKIP?" title="Ansanm, travay la dire pi lontan." intro="Yon netwayaj fè yon diferans jodi a. Yon ekip kenbe diferans lan chak semèn." action={{ to: '/download', label: 'Kreye yon ekip nan aplikasyon an' }} steps={[
      { emoji: 'people-hugging', title: 'Moun ou konnen', text: 'Rasanble vwazen, zanmi oswa manm yon asosyasyon nan yon sèl kote.' },
      { emoji: 'calendar', title: 'Yon ritm regilye', text: 'Planifye netwayaj youn apre lòt pou menm katye a, san rekòmanse chak fwa.' },
      { emoji: 'coin', title: 'Yon kanpay', text: 'Prepare yon bidjè klè pou materyèl ak travay la, epi resevwa kontribisyon.' },
      { emoji: 'trophy', title: 'Yon istwa piblik', text: 'Chak netwayaj verifye ajoute nan pwofil piblik ekip la, pou tout moun wè travay nou fè.' },
    ]}/>
  </div>;
}
