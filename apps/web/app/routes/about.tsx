import { Link } from 'react-router';
import type { Route } from './+types/about';
import { Arrow, Emoji } from '../components/brand';
import { GuideSteps, Principles } from '../components/sections';
import { siteOrigin } from '../lib/site.server';

export function loader() { return { origin: siteOrigin() }; }
export function meta({ loaderData: data }: Route.MetaArgs) {
  const title = 'Sou Lakay · Lakay', description = 'Poukisa Lakay egziste, kijan li mache, ak prensip ki gide travay la: prèv, transparans, vi prive ak Kreyòl.';
  return [{ title }, { name: 'description', content: description }, { property: 'og:title', content: title }, { property: 'og:description', content: description }, ...(data?.origin ? [{ tagName: 'link', rel: 'canonical', href: `${data.origin}/about` }] : [])];
}

const pillars = [
  { emoji: 'camera', title: 'Wè', text: 'Moun nan katye a siyale kote ki sal ak yon foto ak yon pozisyon sou kat la.' },
  { emoji: 'megaphone', title: 'Rasanble', text: 'Yon òganizatè oswa yon ekip planifye yon netwayaj epi envite vwazen yo.' },
  { emoji: 'check-mark-button', title: 'Verifye', text: 'Foto anvan ak apre, prezans sou plas ak konfimasyon moun ki te la fè travay la konte.' },
  { emoji: 'delivery-truck', title: 'Kenbe', text: 'Depo fatra ak sèvis koleksyon regilye ede katye a rete pwòp apre netwayaj la.' },
] as const;

export default function About() {
  return <>
    <section className="container about-hero" aria-labelledby="about-title">
      <div><p className="eyebrow"><span className="status-dot"/> SOU LAKAY</p><h1 id="about-title">Yon katye pwòp<br/>kòmanse ak <span className="purple-text">vwazen.</span></h1></div>
      <div className="about-lede"><p>Lakay se yon aplikasyon ayisyen, an Kreyòl, pou moun ki vle pran swen kote yo rete a. Li ede nou wè sa ki bezwen fèt, mete men ansanm, montre travay la ak prèv, epi jwenn kote fatra a ka ale apre.</p><Link className="button button-ink" to="/download">Jwenn aplikasyon an <Arrow diagonal/></Link></div>
    </section>

    <section className="container about-problem" aria-labelledby="problem-title">
      <div className="about-quote"><Emoji name="speech-balloon"/><p id="problem-title">«Tout moun wè fatra a. Pwoblèm nan se pa bon volonte: se kiyès, kilè, ak kote pou l ale apre.»</p></div>
      <div className="about-problem-copy"><p>Anpil katye gen moun ki pare pou bay yon kout men. Men san yon kote pou yo jwenn, yon plan klè ak yon fason pou montre sa ki fèt, efò yo dispèse epi travay la pa dire.</p><p>Lakay bay chak etap yon kote: siyale, òganize, verifye, epi konekte katye a ak sèvis ki ka kenbe l pwòp.</p></div>
    </section>

    <section className="container section"><GuideSteps id="pillars-title" eyebrow="KIJAN LAKAY MACHE" title="Kat etap, yon sèl katye." steps={pillars} action={{ to: '/#kijan', label: 'Gade etap yo sou paj dakèy la' }}/></section>

    <section className="container about-verify" aria-labelledby="verify-title">
      <div className="about-verify-art" aria-hidden="true"><Emoji name="magnifying-glass"/><span>Anvan</span><span>Apre</span></div>
      <div><p className="eyebrow">VERIFIKASYON</p><h2 id="verify-title">Sa nou montre,<br/>nou ka pwouve l.</h2><p>Yon aktivite ki sèlman anonse pa konte kòm yon netwayaj verifye. Lakay sèvi ak foto anvan ak apre, prezans sou plas ak konfimasyon moun ki te patisipe, oswa revizyon yon administratè endepandan.</p><p>Se poutèt sa chif sou paj enpak la ka monte pi dousman: yo montre sèlman travay ki fèt vre.</p><Link className="text-link" to="/impact">Gade rezilta verifye yo <Arrow/></Link></div>
    </section>

    <Principles/>

    <section className="container join-section about-join" aria-labelledby="about-join-title"><div><p className="eyebrow">ANN KÒMANSE.</p><h2 id="about-join-title">Katye ou ap tann ou.</h2><div className="about-join-actions"><Link className="button button-ink" to="/cleanups">Jwenn yon netwayaj <Arrow diagonal/></Link><Link className="text-link" to="/teams">Oswa jwenn yon ekip <Arrow/></Link></div></div><Emoji name="house" className="join-seedling"/><span className="join-doodle" aria-hidden="true">✳</span></section>
  </>;
}
