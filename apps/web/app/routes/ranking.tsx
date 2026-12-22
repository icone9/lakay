import { Link, useNavigation } from 'react-router';
import type { Route } from './+types/ranking';
import { Arrow, Emoji } from '../components/brand';
import { RankingMap } from '../components/area-map';
import { DirectoryIssue, EmptyDirectory } from '../components/directories';
import { formatValue, methods, periods, rankingUrl, readRanking, type Method, type Period } from '../lib/areas';
import { areaRanking } from '../lib/areas.server';
import { pageMeta } from '../lib/directories';
import { failedList, publicHeaders, unavailable } from '../lib/directory-loaders.server';
import { siteOrigin } from '../lib/site.server';
export { DirectoryError as ErrorBoundary } from '../components/directories';
export const headers = publicHeaders;
export async function loader({ request }: Route.LoaderArgs) {
  const base = { ...readRanking(request.url), origin: siteOrigin() };
  try { return { ...base, ...await areaRanking(base.method, base.period), issue: null }; }
  catch (error) { return unavailable({ ...base, items: [], notEnough: 0, waiting: [] as string[], issue: failedList(error) }); }
}
export function meta({ loaderData: d }: Route.MetaArgs) { return pageMeta('Klasman zòn yo', 'Ki zòn ki pi aktif, ki pi pwòp dapre moun ki rete ladan yo, ak ki zòn ki fè plis pwogrè kont fatra.', d?.origin ?? null, '/ranking', !d || !!d.issue || d.method !== 'points' || d.period !== 'month'); }
const medals = ['🥇', '🥈', '🥉'];
export default function Ranking({ loaderData: d }: Route.ComponentProps) {
  const navigation = useNavigation(), m = methods[d.method];
  return <div className="container directory-page ranking-page">
    <header className="directory-heading"><div><p className="eyebrow">KLASMAN ZÒN YO</p><h1>Ki zòn ki<br/><span className="purple-text">mennen?</span></h1></div><p>Twa fason pou gade zòn yo: sa moun yo fè, sa yo di sou zòn yo, ak pwogrè nou ka mezire. Klike sou yon zòn pou wè foto li, netwayaj li, ekip li ak konpayi fatra li.</p></header>
    <div className="ranking-controls">
      <nav className="directory-tabs" aria-label="Fason pou klase">{(Object.keys(methods) as Method[]).map(k => <Link key={k} aria-current={d.method === k ? 'page' : undefined} to={rankingUrl(k, d.period)}>{methods[k].label}</Link>)}</nav>
      <nav className="directory-tabs period-tabs" aria-label="Peryòd">{(Object.keys(periods) as Period[]).map(k => <Link key={k} aria-current={d.period === k ? 'page' : undefined} to={rankingUrl(d.method, k)}>{periods[k]}</Link>)}</nav>
    </div>
    <p className="ranking-explain">{m.explain}</p>
    <div className={d.issue ? undefined : 'ranking-split'}>
    {d.issue ? null : <aside className="ranking-map-side" aria-label="Kat klasman an"><RankingMap method={d.method} items={d.items} waiting={d.waiting}/></aside>}
    <section aria-label="Zòn yo, nan lòd" aria-busy={navigation.state !== 'idle'}>
      {d.issue ? <DirectoryIssue kind={d.issue} retry={rankingUrl(d.method, d.period)}/> : d.items.length === 0 ? <EmptyDirectory title={d.method === 'vote' ? 'Okenn zòn poko gen 3 vòt pou peryòd sa a.' : d.method === 'progress' ? 'Okenn zòn poko gen ase done pou yon nòt pwogrè.' : 'Pa gen pwen ankò pou peryòd sa a.'}>Ouvri aplikasyon Lakay pou rapòte fatra, òganize yon netwayaj oswa bay nòt pou zòn ou.</EmptyDirectory> :
        <ol className="ranking-list">{d.items.map((a, i) => <li key={a.communityId} className={i < 3 ? 'ranking-top' : undefined}>
          <span className="ranking-place" aria-label={`Plas ${i + 1}`}>{i < 3 ? medals[i] : i + 1}</span>
          <div className="ranking-name"><h2><Link to={`/areas/${a.communityId}`}>{a.name}</Link></h2><p>{a.department} · {new Intl.NumberFormat('fr-HT').format(a.count)} {m.count}</p></div>
          {d.method !== 'points' ? <span className="ranking-bar" aria-hidden="true"><span style={{ width: `${(a.value / (d.method === 'vote' ? 5 : 100)) * 100}%` }}/></span> : null}
          <span className="ranking-value"><strong>{formatValue(d.method, a.value)}</strong> {m.unit}</span>
          <Link className="card-open" to={`/areas/${a.communityId}`} aria-label={`Gade zòn ${a.name}`}><Arrow diagonal/></Link>
        </li>)}</ol>}
      {!d.issue && d.notEnough > 0 ? <p className="results-note">{d.notEnough} lòt zòn poko gen ase done pou yo klase.</p> : null}
    </section>
    </div>
    <section className="ranking-method" aria-labelledby="method-title">
      <div className="section-heading"><div><p className="eyebrow">KIJAN NOU KALKILE</p><h2 id="method-title">Twa mezi, pa youn.</h2></div></div>
      <div className="ranking-method-grid">
        <article><Emoji name="trophy"/><h3>Pwen</h3><p>Chak rapò, netwayaj verifye ak vizit depo bay pwen. Yon zòn ki gen anpil pwen se yon zòn kote moun yo aktif. Sa pa vle di li deja pwòp.</p></article>
        <article><Emoji name="speech-balloon"/><h3>Vòt</h3><p>Moun ki rete nan zòn nan bay li yon nòt chak semèn, 1 rive 5. Yon moun gen yon sèl vòt pa semèn, pou zòn kote li rete a sèlman. Nou montre mwayèn nan lè omwen 3 moun vote.</p></article>
        <article><Emoji name="check-mark-button"/><h3>Pwogrè sou 100</h3><p>40 pou fatra rapòte ki netwaye, 25 pou netwayaj verifye, 20 pou fatra ki toujou la (plis li grav, plis li retire), 15 pou depo fatra ki mache. Fòk gen omwen 3 rapò oswa netwayaj nan peryòd la.</p></article>
      </div>
      <p className="small-note">Yon zòn ki gen mwens itilizatè ka gen mwens rapò. Se poutèt sa nou pa janm klase yon zòn kòm "pi sal": nou montre sa ki amelyore.</p>
      <Link className="button button-ink" to="/download">Bay nòt pou zòn ou nan aplikasyon an <Arrow/></Link>
    </section>
  </div>;
}
