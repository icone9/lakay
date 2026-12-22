import { Link } from 'react-router';
import type { Route } from './+types/download';
import { Arrow, Emoji } from '../components/brand';
import { downloadUrl, siteOrigin } from '../lib/site.server';

export function loader() { return { androidUrl: downloadUrl(), origin: siteOrigin() }; }
export function meta({ loaderData: data }: Route.MetaArgs) {
  return [{ title: 'Jwenn aplikasyon Lakay · Lakay' }, { name: 'description', content: 'Gade disponiblite aplikasyon Lakay la ak premye pilòt Android la.' }, ...(data?.origin ? [{ tagName: 'link', rel: 'canonical', href: `${data.origin}/download` }] : [])];
}

export default function Download({ loaderData }: Route.ComponentProps) {
  return <><section className="container download-page"><div className="download-art" aria-hidden="true"><Emoji name="seedling"/><span>Yon ti aksyon.<br/>Yon gwo chanjman.</span></div><div><p className="eyebrow">LAKAY, NAN MEN OU.</p><h1>Premye pa a,<br/><span className="purple-text">se ansanm.</span></h1><p className="download-intro">Siyale. Òganize. Mete men. Pran swen katye ou ak moun ki bò kote ou.</p>
    <div className="availability"><span className="availability-label"><span className="status-dot"/>{loaderData.androidUrl ? 'PILÒT ANDROID DISPONIB' : 'PILÒT ANDROID AN PREPARASYON'}</span><h2>{loaderData.androidUrl ? 'Premye vèsyon an pare pou eseye.' : 'Nou ap prepare premye vèsyon an.'}</h2><p>{loaderData.androidUrl ? 'Sa a se yon vèsyon pilòt pou Android. Telechaje APK a sou telefòn ou epi suiv enstriksyon Android yo pou enstale l.' : 'Lyen telechajman an ap parèt isit la lè yon vèsyon pilòt pare. Pou kounye a, pa gen APK oswa lyen magazen ki pibliye sou paj sa a.'}</p>{loaderData.androidUrl ? <a className="button button-ink" href={loaderData.androidUrl} rel="noreferrer">Telechaje pou Android <Arrow diagonal/></a> : null}<p className="small-note">Vèsyon iPhone ak piblikasyon sou magazen aplikasyon yo poko anonse.</p></div>
    <div className="already-installed"><h2>Ou deja gen Lakay?</h2><p>Ouvri aplikasyon ki sou telefòn ou a pou kontinye.</p><a className="text-link" href="lakay://">Ouvri aplikasyon Lakay <Arrow diagonal/></a></div><Link className="text-link back-link" to="/">← Retounen nan paj dakèy la</Link>
  </div></section>
  <section className="container download-features" aria-labelledby="download-features-title"><p className="eyebrow">NAN APLIKASYON AN</p><h2 id="download-features-title">Sa w ap ka fè.</h2><ul>{([
    ['world-map', 'Siyale kote ki sal', 'Foto ak pozisyon sou kat la.'],
    ['broom', 'Patisipe nan netwayaj', 'Enskri epi konfime prezans ou.'],
    ['people-hugging', 'Fè yon ekip', 'Ak vwazen ou, pou katye ou.'],
    ['wastebasket', 'Jwenn yon depo fatra', 'Oswa pwopoze youn.'],
    ['delivery-truck', 'Mande koleksyon lakay', 'Epi peye ak MonCash.'],
    ['coin', 'Sipòte yon kanpay', 'Wè balans lan epi kontribiye.'],
    ['trophy', 'Swiv klasman an', 'Kominote ak moun ki pi aktif.'],
    ['bell', 'Resevwa notifikasyon', 'Pou kote ak aktivite ou swiv.'],
  ] as const).map(([emoji, title, text]) => <li key={title}><Emoji name={emoji}/><div><strong>{title}</strong><span>{text}</span></div></li>)}</ul></section>
  </>;
}
