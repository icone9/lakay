import { Link } from 'react-router';
import type { Route } from './+types/home';
import { Arrow, Emoji, LogoMark } from '../components/brand';
import { Audiences, FeatureBento, Principles } from '../components/sections';
import { downloadUrl, publicImpact, siteOrigin } from '../lib/site.server';

export async function loader() {
  return { impact: await publicImpact(), origin: siteOrigin(), androidAvailable: !!downloadUrl() };
}

export function meta({ loaderData: data }: Route.MetaArgs) {
  const title = 'Lakay — Ann fè Ayiti pi pwòp, ansanm.';
  const description = 'Siyale kote ki sal, mete men ak vwazen ou, epi fè katye ou pi pwòp. Dekouvri mouvman Lakay la.';
  return [{ title }, { name: 'description', content: description }, { property: 'og:title', content: title }, { property: 'og:description', content: description }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }, ...(data?.origin ? [{ tagName: 'link', rel: 'canonical', href: data.origin }, { property: 'og:url', content: data.origin }] : [])];
}

const steps = [
  { number: '01', title: 'Ou wè li. Ou siyale l.', text: 'Yon kote ki sal? Pran yon foto epi make kote a nan aplikasyon an. Se la chanjman an kòmanse.', emoji: 'camera', tone: 'orange' },
  { number: '02', title: 'Nou mete men ansanm.', text: 'Òganize yon netwayaj, envite vwazen ou, epi pote sa ou kapab. Chak moun gen yon bagay pou l bay.', emoji: 'broom', tone: 'purple' },
  { number: '03', title: 'Katye a respire ankò.', text: 'Pran foto apre a, montre sa nou ranmase, epi fè travay la verifye ak moun ki te la.', emoji: 'seedling', tone: 'lime' },
] as const;

export default function Home({ loaderData }: Route.ComponentProps) {
  const { impact } = loaderData;
  return <>
    <section className="container hero" aria-labelledby="hero-title">
      <div className="hero-copy">
        <p className="eyebrow"><span className="status-dot"/> YON MOUVMAN KI KÒMANSE LAKAY</p>
        <h1 id="hero-title">Ann fè Ayiti<br/>pi pwòp,<br/><span className="hero-emphasis">ansanm.<svg viewBox="0 0 420 24" preserveAspectRatio="none" aria-hidden="true"><path d="M6 17C115 1 250 1 414 12"/></svg></span></h1>
        <p className="hero-description">Yon foto. Kèk vwazen. Yon katye ki chanje.<br className="desktop-break"/> Lakay mete nou ansanm pou nou pran swen kote n ap viv la.</p>
        <div className="hero-actions"><Link className="button button-ink" to="/download">Jwenn aplikasyon an <Arrow diagonal/></Link><a className="text-link" href="#kijan">Gade kijan sa mache <span aria-hidden="true">↓</span></a></div>
        <p className="hero-footnote">Pou katye nou. Pou moun pa nou. Pou Ayiti. <span aria-hidden="true">🇭🇹</span></p>
      </div>
      <div className="hero-art" role="img" aria-label="Yon jèn plant, yon bale, resiklaj ak yon kay sou koulè vivan Lakay yo.">
        <div className="art-circle art-purple"/><div className="art-circle art-orange"/><div className="art-circle art-pink"/>
        <img className="art-seedling" src="/emoji/seedling.svg" width="240" height="240" alt="" fetchPriority="high"/>
        <Emoji name="broom" className="art-broom"/><Emoji name="recycling-symbol" className="art-recycle"/><Emoji name="house" className="art-house"/><Emoji name="sparkles" className="art-sparkles"/>
        <span className="art-note art-note-top">Se lakay nou.</span><span className="art-note art-note-bottom">Ann pran swen l.</span>
        <span className="art-stamp"><LogoMark/><span>TI AKSYON.<br/>GWO CHANJMAN.</span></span>
      </div>
    </section>

    <div className="mission-band"><div className="mission-track">{[0, 1, 2, 3].map(copy => <div key={copy} aria-hidden={copy > 0 ? true : undefined}><span>Yon katye pi pwòp</span><span aria-hidden="true">✳</span><span>Yon kominote pi fò</span><span aria-hidden="true">✳</span><span>Yon Ayiti pi bèl</span><span aria-hidden="true">✳</span><span>Lakay se nou</span><span aria-hidden="true">✳</span></div>)}</div></div>

    <section className="container section how-section" id="kijan" aria-labelledby="how-title">
      <div className="section-heading"><div><p className="eyebrow">PA BEZWEN TANN. ANN KÒMANSE.</p><h2 id="how-title">Gwo chanjman.<br/>Twa ti pa.</h2></div><p>Ou pa bezwen fè tout bagay poukont ou.<br/>Se pou sa Lakay la.</p></div>
      <div className="steps">{steps.map(step => <article className={`step step-${step.tone}`} key={step.number}><div className="step-top"><span>{step.number}</span><Emoji name={step.emoji}/></div><h3>{step.title}</h3><p>{step.text}</p></article>)}</div>
    </section>

    <FeatureBento/>

    <section className="container section community-section" id="netwayaj" aria-labelledby="community-title">
      <div className="community-scene" aria-hidden="true">
        <span className="scene-caption">NOU GEN PLAS POU OU.</span>
        <div className="scene-orbit"/>
        <Emoji name="people-hugging" className="scene-people"/>
        <span className="scene-bubble bubble-time">Yon ti tan.</span><span className="scene-bubble bubble-hands">Yon kout men.</span><span className="scene-bubble bubble-together">Anpil diferans.</span>
        <Emoji name="raising-hands" className="scene-hands"/>
        <span className="scene-bottom">Se ansanm nou pi fò. <span>↗</span></span>
      </div>
      <div className="community-copy"><p className="eyebrow">NETWAYAJ NAN KATYE OU</p><h2 id="community-title">Se pa sèlman<br/>fatra n ap<br/>{' '}<span className="purple-text">ranmase.</span></h2><p>N ap fè konesans. N ap bay yon kout men. N ap montre sa ki posib lè vwazen mete tèt ansanm.</p><p>Patisipe nan yon netwayaj oswa òganize pa ou nan aplikasyon Lakay la.</p><Link className="button button-ink" to="/cleanups">Mete men nan katye ou <Arrow diagonal/></Link></div>
    </section>

    <section className="team-section" id="ekip" aria-labelledby="teams-title"><div className="container team-inner"><div><p className="eyebrow">YON FWA SE BYEN. ANSANM SE PI BON.</p><h2 id="teams-title">Jwenn moun pa ou.<br/>Fè ekip pou katye ou.</h2></div><div><p>Kreye yon ekip ak vwazen ou. Òganize netwayaj regilyèman, pataje efò a, epi kontinye pran swen menm kote yo.</p><Link className="text-link" to="/teams">Dekouvri ekip yo <Arrow diagonal/></Link></div><Emoji name="house" className="team-house"/></div></section>

    <Audiences/>

    <section className="container section impact-section" id="enpak" aria-labelledby="impact-title"><div className="section-heading"><div><p className="eyebrow">TRAVAY KI FÈT. REZILTA KI VERIFYE.</p><h2 id="impact-title">Nou fè l.<br/>Nou montre l.</h2></div><div><p>Chak netwayaj gen yon istwa.<br/>Prèv yo fè pati istwa a.</p><Link className="text-link" to="/impact">Gade tout rezilta yo <Arrow/></Link></div></div>
      {impact.status === 'ready' ? <div className="impact-stats">{([['Netwayaj verifye', impact.summary.cleanups], ['Sak ranmase', impact.summary.bags], ['Moun ki patisipe', impact.summary.people], ['Komin', impact.summary.communes]] as const).map(([label, value]) => <div key={label}><strong>{new Intl.NumberFormat('fr-HT').format(value)}</strong><span>{label}</span></div>)}</div> : <div className="impact-message"><Emoji name="seedling"/><div><h3>Chak ti efò konte.</h3><p>{impact.status === 'unavailable' ? 'Rezilta yo pa disponib pou moman an. Sa pa vle di pa gen travay ki fèt. Tanpri retounen pita.' : 'Rezilta kominote a ap parèt isit la lè done piblik yo disponib. Se sèlman netwayaj verifye n ap konte.'}</p></div></div>}
      <div className="verification-list"><div><span className="check" aria-hidden="true">✓</span><span>Foto anvan ak apre</span></div><div><span className="check" aria-hidden="true">✓</span><span>Prezans sou plas</span></div><div><span className="check" aria-hidden="true">✓</span><span>Travay verifye ansanm</span></div></div>
    </section>

    <section className="container collection-section" id="koleksyon" aria-labelledby="collection-title"><div className="collection-copy"><p className="eyebrow">EPI APRE NETWAYAJ LA?</p><h2 id="collection-title">Fatra a bezwen<br/>yon kote pou l ale.</h2><p>Dekouvri konpayi koleksyon ki sèvi zòn ou. Gade jou pasaj yo, pri plan yo ak kalite fatra yo pran.</p><Link className="button button-ink" to="/providers">Dekouvri sèvis koleksyon <Arrow diagonal/></Link><p className="small-note">Apwobasyon yon pwofil pa yon lisans ni yon garanti sèvis.</p></div><div className="collection-art" aria-hidden="true"><Emoji name="delivery-truck"/><span className="collection-pin"><Emoji name="round-pushpin"/></span><svg viewBox="0 0 360 170" fill="none"><path d="M25 140h185c120 0 100-110 28-110h-43" stroke="currentColor" strokeWidth="3" strokeDasharray="8 9" strokeLinecap="round"/></svg></div></section>

    <Principles/>

    <section className="container section faq-section" id="kesyon" aria-labelledby="faq-title"><div><p className="eyebrow">ANN KLARIFYE KÈK BAGAY.</p><h2 id="faq-title">Ou gen<br/>{' '}kesyon?</h2></div><div className="faq-list">{[
      ['Kisa Lakay ye?', 'Lakay se yon aplikasyon pou moun ki vle pran swen katye yo. Ou ka siyale kote ki sal, òganize oswa patisipe nan netwayaj, fè ekip ak vwazen ou, epi wè travay ki verifye yo.'],
      ['Èske mwen bezwen yon kont pou li paj sa a?', 'Non. Ou ka dekouvri Lakay sou sit sa a san kont. Pou patisipe, òganize oswa mande yon sèvis koleksyon, sèvi ak kont ou nan aplikasyon an.'],
      ['Èske aplikasyon an disponib pou telechaje?', loaderData.androidAvailable ? 'Wi. Paj aplikasyon an gen yon lyen pou premye pilòt Android la ak enfòmasyon pou enstale l. Vèsyon iPhone ak lyen magazen yo poko anonse.' : 'Nou ap prepare premye pilòt Android la. Paj aplikasyon an ap montre lyen telechajman an lè yon vèsyon pare. Pa gen lyen App Store oswa Google Play ki anonse pou kounye a.'],
      ['Kisa yon depo fatra ye?', 'Se yon kote fatra katye a ka ale: yon kwen pou poubèl, kote kamyon an ka pase. Nan aplikasyon an, vwazen yo ka pwopoze yon depo, vin gadyen l epi montre foto pou swiv eta l.'],
      ['Kijan yon konpayi koleksyon parèt sou Lakay?', 'Konpayi a kreye pwofil li nan aplikasyon an, ak zòn li sèvi ak plan li yo, epi yon administratè Lakay revize l. Apwobasyon an pa yon lisans ni yon garanti sèvis.'],
      ['Kijan nou verifye yon netwayaj?', 'Lakay sèvi ak foto anvan ak apre, prezans sou plas ak konfimasyon moun ki patisipe oswa revizyon yon administratè endepandan. Yon aktivite ki sèlman anonse pa konte kòm yon netwayaj verifye.'],
    ].map(([question, answer]) => <details key={question}><summary>{question}<span aria-hidden="true">+</span></summary><p>{answer}</p></details>)}</div></section>

    <section className="container join-section" aria-labelledby="join-title"><div><p className="eyebrow">SA KA KÒMANSE AK OU.</p><h2 id="join-title">Lakay pi bèl<br/>lè nou mete men.</h2><Link className="button button-ink" to="/download">Ann fè premye pa a <Arrow diagonal/></Link></div><Emoji name="seedling" className="join-seedling"/><span className="join-doodle" aria-hidden="true">✳</span></section>
  </>;
}
