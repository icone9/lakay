import { Link } from 'react-router';
import { Arrow, Emoji } from './brand';

/** Marketing sections shared by the home, about and directory pages. Copy describes only what the app does today. */

export function FeatureBento() {
  return <section className="container section features-section" id="aplikasyon" aria-labelledby="features-title">
    <div className="section-heading"><div><p className="eyebrow">YON SÈL APLIKASYON. TOUT KATYE A.</p><h2 id="features-title">Tout sa w bezwen<br/>pou pran swen lakay.</h2></div><p>Soti nan premye foto a rive nan kamyon ki pase chak semèn: Lakay mete tout etap yo nan menm kote.</p></div>
    <div className="bento">
      <article className="bento-card bento-map">
        <div><Emoji name="world-map"/><h3>Kat ak siyalman</h3><p>Wè kote ki sal nan katye ou sou kat la. Pran yon foto, make plas la, epi swiv sa k ap fèt.</p></div>
        <PhoneMock/>
      </article>
      <article className="bento-card bento-cleanups"><Emoji name="check-mark-button"/><h3>Netwayaj ki verifye</h3><p>Òganize yon netwayaj, enskri, konfime prezans sou plas, epi montre foto anvan ak apre. Se travay verifye sèlman ki konte.</p><div className="bento-proof" aria-hidden="true"><span>Anvan</span><span>Apre</span></div></article>
      <article className="bento-card bento-teams"><Emoji name="trophy"/><h3>Ekip ak klasman</h3><p>Fè ekip ak vwazen ou epi wè ki kominote ak ki moun ki pi aktif semèn sa ak mwa sa.</p></article>
      <article className="bento-card bento-sites"><Emoji name="wastebasket"/><h3>Depo fatra</h3><p>Jwenn oswa pwopoze kote fatra a ka ale, epi vin gadyen yon depo.</p></article>
      <article className="bento-card bento-alerts"><Emoji name="bell"/><h3>Notifikasyon</h3><p>Yon netwayaj nan yon kote ou swiv, yon fakti ki pare, yon kontribisyon ki rive: ou resevwa l sou telefòn ou.</p></article>
      <article className="bento-card bento-collection"><Emoji name="delivery-truck"/><h3>Koleksyon lakay ou</h3><p>Chwazi yon konpayi ki sèvi zòn ou, mande yon plan, epi peye abònman an ak MonCash dirèkteman nan aplikasyon an.</p><span className="bento-tag">MonCash</span></article>
      <article className="bento-card bento-funds"><Emoji name="coin"/><h3>Kanpay ak kontribisyon</h3><p>Ekip yo prepare yon bidjè pou travay la. Tout moun ka wè balans kanpay la epi bay yon kontribisyon.</p></article>
    </div>
  </section>;
}

/** A drawn phone screen: the map with reported spots and a report sheet. Decorative. */
function PhoneMock() {
  return <div className="phone" aria-hidden="true">
    <div className="phone-screen">
      <div className="phone-bar"><span>9:41</span><span className="phone-notch"/><span>●●●</span></div>
      <div className="phone-map">
        <span className="map-road road-a"/><span className="map-road road-b"/><span className="map-road road-c"/>
        <span className="map-block block-a"/><span className="map-block block-b"/><span className="map-block block-c"/>
        <span className="map-pin pin-a"><Emoji name="round-pushpin"/></span><span className="map-pin pin-b"><Emoji name="round-pushpin"/></span>
        <span className="map-me"/>
      </div>
      <div className="phone-sheet"><span className="sheet-handle"/><strong>Kote sal siyale</strong><span>Delmas 33 · 3 vwazen wè l</span><span className="sheet-button">Òganize yon netwayaj</span></div>
    </div>
  </div>;
}

const audiences = [
  { emoji: 'house', who: 'Rezidan', title: 'Pou moun k ap viv nan katye a', text: 'Siyale yon kote ki sal, patisipe nan yon netwayaj toupre ou, epi mande yon sèvis koleksyon pou kay ou.', to: '/cleanups', link: 'Jwenn yon netwayaj' },
  { emoji: 'megaphone', who: 'Òganizatè', title: 'Pou moun ki renmen mete moun ansanm', text: 'Kreye yon ekip, planifye netwayaj, prepare yon kanpay ak bidjè, epi fè travay la verifye.', to: '/teams', link: 'Dekouvri ekip yo' },
  { emoji: 'delivery-truck', who: 'Konpayi', title: 'Pou sèvis koleksyon fatra', text: 'Pibliye zòn ak plan ou yo, resevwa demann kliyan, epi resevwa peman ou ak MonCash.', to: '/providers', link: 'Wè sèvis koleksyon yo' },
  { emoji: 'red-heart', who: 'Sipòtè', title: 'Pou moun ki vle bay yon kout men', text: 'Sipòte yon kanpay netwayaj oswa travay Lakay la, epi swiv kijan lajan an itilize.', to: '/download', link: 'Jwenn aplikasyon an' },
] as const;

export function Audiences() {
  return <section className="container section audience-section" aria-labelledby="audience-title">
    <div className="audience-intro"><p className="eyebrow">CHAK MOUN GEN PLAS LI.</p><h2 id="audience-title">Pou kiyès<br/><span className="purple-text">Lakay ye?</span></h2><p>Yon katye pwòp se travay tout moun. Lakay bay chak moun yon wòl ki fè sans pou li.</p></div>
    <ol className="audience-list">{audiences.map((a, index) => <li key={a.who}>
      <span className="audience-index">0{index + 1}</span>
      <div className="audience-icon"><Emoji name={a.emoji}/></div>
      <div><p className="audience-who">{a.who}</p><h3>{a.title}</h3><p>{a.text}</p><Link className="text-link" to={a.to}>{a.link} <Arrow/></Link></div>
    </li>)}</ol>
  </section>;
}

const principles = [
  { title: 'Prèv anvan pawòl', text: 'Yon netwayaj konte lè li verifye: foto anvan ak apre, prezans sou plas ak konfimasyon moun ki te la.' },
  { title: 'Lajan ki klè', text: 'Balans yon kanpay vizib pou tout moun. Chak peman gen yon prèv, epi moun ki resevwa l ka konfime oswa rapòte yon pwoblèm.' },
  { title: 'Vi prive respekte', text: 'Ou ka dekouvri Lakay san kont. Nimewo telefòn ou ak adrès kay ou pa parèt sou sit piblik la.' },
  { title: 'Kreyòl dabò', text: 'Lakay ekri an Kreyòl, pou moun ki la, ak mo moun konprann. Se lakay nou, se lang nou.' },
] as const;

export function Principles() {
  return <section className="container principles" aria-labelledby="principles-title">
    <div className="principles-head"><p className="eyebrow">SA NOU KWÈ.</p><h2 id="principles-title">Konfyans<br/>se yon travay.</h2><Emoji name="locked" className="principles-lock"/></div>
    <ol className="principles-list">{principles.map((p, index) => <li key={p.title}><span>0{index + 1}</span><h3>{p.title}</h3><p>{p.text}</p></li>)}</ol>
  </section>;
}

export type GuideStep = { emoji: string; title: string; text: string };

/** A numbered how-to strip, joined by a dashed route. */
export function GuideSteps({ id, eyebrow, title, intro, steps, action }: { id: string; eyebrow: string; title: string; intro?: string; steps: readonly GuideStep[]; action?: { to: string; label: string } }) {
  return <section className="guide" aria-labelledby={id}>
    <div className="section-heading"><div><p className="eyebrow">{eyebrow}</p><h2 id={id}>{title}</h2></div>{intro || action ? <div>{intro ? <p>{intro}</p> : null}{action ? <Link className="text-link" to={action.to}>{action.label} <Arrow/></Link> : null}</div> : null}</div>
    <ol className="guide-steps" style={{ ['--count' as string]: steps.length }}>{steps.map((s, index) => <li key={s.title}><div className="guide-icon"><Emoji name={s.emoji}/><span>{index + 1}</span></div><h3>{s.title}</h3><p>{s.text}</p></li>)}</ol>
  </section>;
}
