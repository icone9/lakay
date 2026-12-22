import { useEffect, useRef } from 'react';
import { Link, Outlet, useLocation, useNavigation } from 'react-router';
import { Arrow, LogoMark } from './brand';

const navigation = [
  ['Kijan sa mache', '/#kijan'],
  ['Netwayaj', '/cleanups'],
  ['Ekip yo', '/teams'],
  ['Koleksyon', '/providers'],
  ['Enpak', '/impact'],
  ['Klasman', '/ranking'],
  ['Sou Lakay', '/about'],
] as const;

export default function SiteLayout() {
  const menu = useRef<HTMLDetailsElement>(null);
  const location = useLocation();
  const navigationState = useNavigation();
  function isCurrent(href: string) { return href.startsWith('/#') ? location.pathname === '/' && location.hash === href.slice(1) : location.pathname === href || location.pathname.startsWith(href + '/') || href === '/cleanups' && location.pathname.startsWith('/cleanup/') || href === '/ranking' && location.pathname.startsWith('/areas/'); }
  // Sections ease in as they scroll into view. Without JavaScript nothing is hidden.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const targets = document.querySelectorAll<HTMLElement>('main .section-heading, main .step, main .community-scene, main .community-copy, main .team-inner, main .impact-stats > div, main .impact-message, main .collection-section, main .faq-list details, main .join-section, main .directory-card, main .collection-plan, main .detail-columns > *, main .provider-overview > *, main .bento-card, main .audience-list li, main .principles, main .guide-steps li, main .about-quote, main .about-problem-copy, main .about-verify > *, main .download-features li');
    const observer = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add('is-in'); observer.unobserve(entry.target); } }), { rootMargin: '0px 0px -8% 0px' });
    targets.forEach(el => { el.classList.add('reveal'); el.style.transitionDelay = `${Array.from(el.parentElement?.children ?? []).indexOf(el) % 4 * 90}ms`; observer.observe(el); });
    document.documentElement.classList.add('reveal-ready');
    return () => observer.disconnect();
  }, [location.pathname, location.search]);
  function closeMenu() { if (menu.current) menu.current.open = false; }
  return <>
    <a className="skip-link" href="#kontni">Ale nan kontni an</a>
    <header className="site-header">
      <div className="container header-inner">
        <Link className="wordmark" to="/" aria-label="Lakay — paj dakèy" onClick={closeMenu}><LogoMark/><span>Lakay</span></Link>
        <nav className="desktop-nav" aria-label="Navigasyon prensipal">{navigation.map(([label, href]) => <Link key={href} to={href} aria-current={isCurrent(href) ? 'page' : undefined}>{label}</Link>)}</nav>
        <Link className="button button-ink header-cta" to="/download">Jwenn aplikasyon an <Arrow diagonal/></Link>
        <details className="mobile-menu" ref={menu} onKeyDown={event => { if (event.key === 'Escape') { closeMenu(); menu.current?.querySelector('summary')?.focus(); } }}>
          <summary aria-label="Meni navigasyon"><span>Meni</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h16M4 16h16"/></svg></summary>
          <nav aria-label="Navigasyon mobil">{navigation.map(([label, href]) => <Link key={href} to={href} aria-current={isCurrent(href) ? 'page' : undefined} onClick={closeMenu}>{label}<Arrow/></Link>)}<Link to="/download" onClick={closeMenu}>Jwenn aplikasyon an <Arrow diagonal/></Link></nav>
        </details>
      </div>
    </header>
    <div className="route-progress" data-pending={navigationState.state !== 'idle'} aria-hidden="true"/>
    <main id="kontni" tabIndex={-1}><Outlet/></main>
    <footer className="site-footer">
      <div className="container footer-top">
        <div><Link className="wordmark" to="/" aria-label="Lakay — paj dakèy"><LogoMark/><span>Lakay</span></Link><p>Katye pa nou.<br/>Responsablite pa nou.</p></div>
        <nav aria-label="Lyen anba paj la"><span className="eyebrow">DEKOUVRI</span>{navigation.slice(1).map(([label, href]) => <Link key={href} to={href}>{label}</Link>)}</nav>
        <nav aria-label="Enfòmasyon sou Lakay"><span className="eyebrow">ANN KÒMANSE</span><Link to="/download">Aplikasyon Lakay</Link><Link to="/#kesyon">Kesyon ou ka genyen</Link><Link to="/#kijan">Kijan sa mache</Link></nav>
        <div className="footer-note"><span className="haiti" aria-hidden="true">🇭🇹</span><p>Fèt pou moun ki kwè<br/>katye yo ka pi bèl.</p></div>
      </div>
      <div className="container footer-giant" aria-hidden="true"><span>Lakay</span></div>
      <div className="container footer-bottom"><span>© {new Date().getFullYear()} Lakay</span><span>Yon ti aksyon ka kòmanse yon gwo chanjman.</span><a href="#kontni">Monte anlè ↑</a></div>
    </footer>
  </>;
}
