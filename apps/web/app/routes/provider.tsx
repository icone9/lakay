import { ServiceMap } from '../components/area-map';
import { Link } from 'react-router';
import type { Route } from './+types/provider';
import { AppAction, EmptyDirectory } from '../components/directories';
import { Arrow, Emoji } from '../components/brand';
import { communities } from '../lib/directories.server';
import { providerDetail } from '../lib/providers.server';
import { money, weekdays } from '../lib/providers';
import { isId, pageMeta } from '../lib/directories';
import { publicFailure, publicHeaders } from '../lib/directory-loaders.server';
import { siteOrigin } from '../lib/site.server';
export { DirectoryError as ErrorBoundary } from '../components/directories';
export const headers = publicHeaders;
export async function loader({ params }: Route.LoaderArgs) {
  if (!params.id || !isId(params.id)) throw new Response('Not found', { status: 404 });
  try { const provider = await providerDetail(params.id);return { provider, communities: await communities(), origin: siteOrigin() }; }
  catch (error) { return publicFailure(error, true); }
}
export function meta({ loaderData: d }: Route.MetaArgs) { return pageMeta(d?.provider.name ?? 'Konpayi pa disponib', d ? `Gade zòn sèvis, orè ak plan koleksyon ${d.provider.name} sou Lakay.` : 'Dekouvri lòt konpayi koleksyon sou Lakay.', d?.origin ?? null, d ? `/providers/${d.provider.id}` : '/providers', !d); }
export default function Provider({ loaderData: { provider: p, communities: places } }: Route.ComponentProps) {
  return <div className="container detail-page provider-detail"><nav className="breadcrumbs" aria-label="Chemen paj la"><Link to="/providers">← Konpayi koleksyon yo</Link></nav><header className="detail-heading"><span className="event-status status-verified">Pwofil apwouve sou Lakay</span><h1>{p.name}</h1><p className="user-description">{p.description}</p></header>
    <div className="provider-overview"><section><p className="eyebrow">KI KOTE YO PASE?</p><h2>Zòn sèvis yo</h2><div className="provider-map"><ServiceMap areaIds={p.serviceAreas.map(a => a.communityId)} name={p.name}/></div><ul className="provider-areas">{p.serviceAreas.map(a => <li key={a.communityId}><h3><Link to={`/areas/${a.communityId}`}>{places.find(c => c.id === a.communityId)?.name ?? a.communityId}</Link></h3><p className="user-description">{a.details}</p></li>)}</ul></section><aside className="provider-policy"><Emoji name="delivery-truck"/><h2>Apre yo ranmase l?</h2><p className="user-description">{p.disposalPolicy}</p><p className="small-note">Se konpayi an ki bay enfòmasyon sa yo. Apwobasyon pwofil la pa yon lisans ni yon garanti sèvis.</p></aside></div>
    <section className="provider-plans" aria-labelledby="plans-title"><div className="section-heading"><div><p className="eyebrow">CHWAZI SA KI MACHE POU LAKAY OU.</p><h2 id="plans-title">Plan koleksyon yo</h2></div><p>Pri yo an goud (HTG), pa mwa.<br/>Orè yo suiv lè Ayiti.</p></div>
      {p.plans.length ? <div className="plan-grid">{p.plans.map(plan => <article className="collection-plan" key={plan.id}><header><h3>{plan.name}</h3><p className="plan-price">{money(plan.priceMinor)}<span>pa mwa</span></p></header><p className="user-description">{plan.description}</p><dl className="plan-facts"><div><dt>Jou pasaj chak semèn</dt><dd>{plan.weekdays.map(day => weekdays[day]).join(' · ')}</dd></div><div><dt>Lè pasaj</dt><dd>{plan.windowStart}–{plan.windowEnd} · Lè Ayiti</dd></div><div><dt>Kantite yo pran</dt><dd>Jiska {plan.bagsPerPickup} sak chak pasaj</dd></div><div><dt>Sa yo pran</dt><dd className="user-description">{plan.acceptedWaste}</dd></div><div><dt>Sa yo pa pran</dt><dd className="user-description">{plan.excludedWaste}</dd></div></dl><details className="plan-terms"><summary>Kondisyon plan an</summary><p className="user-description">{plan.terms}</p></details><AppAction path={`providers/${p.id}`} label={`Mande plan ${plan.name} nan app la`}/></article>)}</div> : <EmptyDirectory title="Pa gen plan piblik disponib pou kounye a.">Konpayi an poko pibliye yon plan oswa li mete plan yo an poz. Retounen pita; pa gen sèvis ki rezève isit la.</EmptyDirectory>}
    </section><section className="service-next"><p className="eyebrow">ANVAN PREMYE PASAJ LA</p><h2>Yon demann.<br/>Yon akseptasyon.<br/>Yon peman verifye.</h2><ol><li>Nan aplikasyon an, chwazi plan an epi ajoute adrès kay ou.</li><li>Konpayi an verifye zòn ou epi aksepte demann lan.</li><li>Peye atravè Lakay selon enstriksyon nan app la. Sèvis la kòmanse apre peman an verifye; yon orè previzyon pa yon pasaj konfime.</li></ol><p>Ou pa peye ni ou pa pran yon abònman sou paj sa a. Pri ak disponiblite yo ka chanje; verifye dènye kondisyon yo nan aplikasyon an.</p></section><Link className="text-link" to="/providers">← Gade lòt konpayi <Arrow/></Link>
  </div>;
}
