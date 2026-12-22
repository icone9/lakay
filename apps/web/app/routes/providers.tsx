import { Link, useNavigation } from 'react-router';
import type { Route } from './+types/providers';
import { GuideSteps } from '../components/sections';
import { Arrow, Emoji } from '../components/brand';
import { CommuneFilter, DirectoryIssue, EmptyDirectory } from '../components/directories';
import { communities } from '../lib/directories.server';
import { providerDirectory } from '../lib/providers.server';
import { providerPageUrl, readProviderFilters } from '../lib/providers';
import { pageMeta } from '../lib/directories';
import { failedList, publicHeaders, unavailable } from '../lib/directory-loaders.server';
import { siteOrigin } from '../lib/site.server';
export { DirectoryError as ErrorBoundary } from '../components/directories';
export const headers = publicHeaders;
export async function loader({ request }: Route.LoaderArgs) {
  const filters = readProviderFilters(request.url), base = { ...filters, origin: siteOrigin() };
  try {
    const [page, places] = await Promise.all([providerDirectory(filters), communities()]);
    if (filters.communityId && !places.some(c => c.id === filters.communityId)) throw new Response('Komin sa a pa valab.', { status: 400 });
    return { ...base, ...page, communities: places, issue: null };
  } catch (error) { if (error instanceof Response) throw error;return unavailable({ ...base, items: [], nextCursor: null, communities: [], issue: failedList(error) }); }
}
export function meta({ loaderData: d }: Route.MetaArgs) { return pageMeta('Sèvis koleksyon fatra', 'Jwenn konpayi koleksyon apwouve ki sèvi komin ou. Gade zòn, plan ak pri yo.', d?.origin ?? null, '/providers', !d || !!d.issue || !!d.cursor); }
export default function Providers({ loaderData: d }: Route.ComponentProps) {
  const navigation = useNavigation();
  return <div className="container directory-page"><header className="directory-heading"><div><p className="eyebrow">YON KATYE PWÒP, CHAK SEMÈN.</p><h1>Fatra a pare.<br/><span className="purple-text">Kiyès k ap pase?</span></h1></div><p>Jwenn yon konpayi ki sèvi zòn ou. Konpare jou pasaj, pri ak kalite fatra yo pran, san ou pa bezwen yon kont.</p></header>
    <div className="directory-toolbar"><p className="toolbar-intro">Pwofil apwouve sou Lakay. Apwobasyon pa yon lisans ni yon garanti sèvis.</p>{!d.issue ? <CommuneFilter communities={d.communities} communityId={d.communityId} action="/providers"/> : null}</div>
    <section aria-label="Konpayi koleksyon yo" aria-busy={navigation.state !== 'idle'}>{d.issue ? <DirectoryIssue kind={d.issue} retry={providerPageUrl({ communityId: d.communityId })}/> : <><p className="results-note" role="status">{d.items.length} konpayi sou paj sa a · Sèlman pwofil apwouve</p>{d.items.length ? <div className="directory-grid provider-grid">{d.items.map(p => <article className="directory-card provider-card" key={p.id}><div className="provider-card-mark"><Emoji name="delivery-truck"/><span className="event-status status-verified">Pwofil apwouve</span></div><h2><Link to={`/providers/${p.id}`}>{p.name}</Link></h2><p className="provider-description">{p.description}</p><p className="service-area-list">{p.serviceAreas.map(a => d.communities.find(c => c.id === a.communityId)?.name ?? a.communityId).join(' · ')}</p><Link className="text-link" to={`/providers/${p.id}`}>Gade zòn, plan ak pri <Arrow diagonal/></Link></article>)}</div> : <EmptyDirectory title="Pa gen konpayi nan lis sa a pou kounye a.">Eseye yon lòt komin oswa retounen pita. Sa pa vle di pa gen sèvis nan zòn ou.</EmptyDirectory>}
      {(d.cursor || d.nextCursor) ? <nav className="directory-pager" aria-label="Paj konpayi yo">{d.cursor ? <Link className="text-link" to={providerPageUrl({ communityId: d.communityId })}>← Retounen nan premye paj la</Link> : <span/>}{d.nextCursor ? <Link className="button button-ink" to={providerPageUrl({ communityId: d.communityId, cursor: d.nextCursor })}>Paj apre a <Arrow/></Link> : null}</nav> : null}</>}
    </section>
    <GuideSteps id="subscribe-title" eyebrow="KIJAN ABÒNMAN AN MACHE" title="Yon kamyon ki pase, chak semèn." intro="Tout etap yo fèt nan aplikasyon an. Ou toujou konnen sa w ap peye ak kilè kamyon an ap pase." steps={[
      { emoji: 'magnifying-glass', title: 'Chwazi yon plan', text: 'Konpare jou pasaj, pri ak kalite fatra chak konpayi pran nan zòn ou.' },
      { emoji: 'house', title: 'Voye demann lan', text: 'Ajoute adrès kay ou. Konpayi a konfime li ka sèvi zòn nan.' },
      { emoji: 'mobile-phone', title: 'Peye ak MonCash', text: 'Peye fakti chak mwa dirèkteman nan aplikasyon an. Ou ka aktive renouvèlman otomatik la.' },
      { emoji: 'delivery-truck', title: 'Pasaj yo pwograme', text: 'Ou wè chak pasaj nan aplikasyon an. Lè yon pasaj fèt, ou konfime l oswa ou rapòte yon pwoblèm.' },
    ]}/>
    <aside className="provider-onboarding"><h2>Ou gen yon sèvis koleksyon?</h2><p>Kreye pwofil konpayi ou nan aplikasyon Lakay, ajoute zòn ak plan ou yo, epi soumèt li pou revizyon.</p><Link className="button button-ink" to="/download">Jwenn aplikasyon an <Arrow diagonal/></Link></aside>
  </div>;
}
