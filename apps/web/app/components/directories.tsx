import { useState } from 'react';
import { Form, isRouteErrorResponse, Link, useNavigation, useRouteError } from 'react-router';
import { Arrow, Emoji } from './brand';
import { count, pageUrl, statuses, when, type CleanupCardData, type Community, type Cursor, type TeamCardData, type TeamCursor } from '../lib/directories';

export function CleanupStatus({ status }: { status: CleanupCardData['status'] }) {
  return <span className={`event-status status-${status}`}>{status === 'verified' ? '✓ ' : ''}{statuses[status]}</span>;
}
function PublicPhoto({ src, alt }: { src: string | null; alt: string }) {
  const [failed, setFailed] = useState(false);
  return src && !failed ? <img src={src} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)}/> : <div className="photo-fallback"><Emoji name="seedling"/><span>Foto a pa disponib</span></div>;
}
export function BeforeAfter({ cleanup, compact = false }: { cleanup: CleanupCardData; compact?: boolean }) {
  return <div className={`before-after ${compact ? 'before-after-compact' : ''}`}>
    <figure><PublicPhoto key={cleanup.beforeUrl} src={cleanup.beforeUrl} alt={`Anvan netwayaj: ${cleanup.title}`}/><figcaption>Anvan</figcaption></figure>
    <figure><PublicPhoto key={cleanup.afterUrl} src={cleanup.afterUrl} alt={`Apre netwayaj: ${cleanup.title}`}/><figcaption>Apre</figcaption></figure>
  </div>;
}
export function CleanupCard({ cleanup }: { cleanup: CleanupCardData }) {
  const done = cleanup.status === 'verified';
  return <article className="directory-card cleanup-card">
    {done ? <BeforeAfter cleanup={cleanup} compact/> : <div className={`cleanup-card-art ${cleanup.status === 'active' ? 'active-art' : ''}`} aria-hidden="true"><Emoji name="broom"/><span>{cleanup.communityName ?? 'Ayiti'}</span><span className="card-art-spark">✳</span></div>}
    <div className="directory-card-body"><CleanupStatus status={cleanup.status}/><h2><Link to={`/cleanup/${cleanup.id}`}>{cleanup.title}</Link></h2><p className="card-location">{cleanup.communityName ?? 'Ayiti'} · <time dateTime={new Date(cleanup.startsAt).toISOString()}>{when(cleanup.startsAt)}</time></p>
      {cleanup.teamId && cleanup.teamName ? <Link className="card-team" to={`/teams/${cleanup.teamId}`}>{cleanup.teamName} ↗</Link> : null}
      <div className="card-bottom"><span>{count(cleanup.participants)} {done ? 'moun ki te la' : 'moun enskri'}{done && cleanup.bagsCollected !== null ? ` · ${count(cleanup.bagsCollected)} sak` : ''}</span><Link className="card-open" to={`/cleanup/${cleanup.id}`} aria-label={`Gade netwayaj ${cleanup.title}`}><Arrow diagonal/></Link></div>
    </div>
  </article>;
}
export function TeamCard({ team, index = 0 }: { team: TeamCardData; index?: number }) {
  return <article className="directory-card team-card"><div className={`team-avatar tone-${index % 3}`} aria-hidden="true">{team.name.slice(0, 1).toLocaleUpperCase('fr-HT')}</div><p className="eyebrow">{team.communityName}</p><h2><Link to={`/teams/${team.id}`}>{team.name}</Link></h2>{team.description ? <p className="team-card-description">{team.description}</p> : <p className="team-card-description">Yon ekip k ap mete men pou katye a.</p>}<div className="card-bottom"><span>{count(team.members)} manm · {count(team.verified)} netwayaj verifye</span><Link className="card-open" to={`/teams/${team.id}`} aria-label={`Gade ekip ${team.name}`}><Arrow diagonal/></Link></div></article>;
}
export function CommuneFilter({ communities, communityId, scope, action }: { communities: Community[]; communityId?: string; scope?: string; action: string }) {
  const navigation = useNavigation();
  return <Form method="get" action={action} className="commune-filter" key={`${communityId}:${scope}`}>
    {scope ? <input type="hidden" name="scope" value={scope}/> : null}
    <label htmlFor="community">Ki komin?</label><select id="community" name="community" defaultValue={communityId ?? ''}><option value="">Tout komin yo</option>{communities.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select><button className="button button-ink" type="submit" disabled={navigation.state !== 'idle'}>Chèche <Arrow/></button>
  </Form>;
}
export function Pager({ path, communityId, scope, nextCursor, hasCursor }: { path: string; communityId?: string; scope?: string; nextCursor: Cursor | TeamCursor | null; hasCursor: boolean }) {
  if (!nextCursor && !hasCursor) return null;
  return <nav className="directory-pager" aria-label="Paj rezilta yo">{hasCursor ? <Link className="text-link" to={pageUrl(path, { communityId, scope })}>← Retounen nan premye paj la</Link> : <span/>}{nextCursor ? <Link className="button button-ink" to={pageUrl(path, { communityId, scope, cursor: nextCursor })}>Paj apre a <Arrow/></Link> : null}</nav>;
}
export function DirectoryIssue({ kind = 'unavailable', retry }: { kind?: 'unavailable' | 'unconfigured'; retry: string }) {
  return <div className="directory-empty"><Emoji name="seedling"/><h2>{kind === 'unconfigured' ? 'Lis la poko disponib sou sit la.' : 'Nou pa ka chaje lis la kounye a.'}</h2><p>Sa pa vle di pa gen aktivite. Ou ka eseye ankò oswa retounen pita.</p><Link className="button button-ink" to={retry} reloadDocument>Eseye ankò <Arrow/></Link></div>;
}
export function EmptyDirectory({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="directory-empty"><Emoji name="seedling"/><h2>{title}</h2><p>{children}</p></div>;
}
export function AppAction({ path, label }: { path: string; label: string }) {
  return <div className="app-action"><a className="button button-ink" href={`lakay://${path}`}>{label}<Arrow diagonal/></a><Link className="text-link" to="/download">Ou poko gen aplikasyon an?</Link><p>Ouvri aplikasyon an pou kontinye. Sa pa enskri ou otomatikman.</p></div>;
}
export function DirectoryError() {
  const error = useRouteError(), status = isRouteErrorResponse(error) ? error.status : 503;
  return <section className="container error-page"><p className="eyebrow">LAKAY · {status}</p><h1>{status === 404 ? 'Nou pa jwenn paj sa a.' : status === 400 ? 'Lyen sa a pa valab.' : 'Nou pa ka chaje paj la.'}</h1><p>{status === 404 ? 'Aktivite, ekip oswa konpayi sa a ka pa disponib ankò.' : status === 400 ? 'Retounen nan lis la pou chwazi yon komin oswa yon lòt paj.' : 'Tanpri eseye ankò nan yon ti moman. Enfòmasyon yo poko disponib.'}</p><div className="error-actions"><Link className="button button-ink" to="/cleanups">Gade netwayaj yo</Link><Link className="text-link" to="/teams">Gade ekip yo</Link><Link className="text-link" to="/providers">Gade konpayi yo</Link></div></section>;
}
