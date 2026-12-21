import { writeFile } from 'node:fs/promises';
import { COMMUNITIES } from './communities';

/** Produces reference data only. Never reads a local database or exports demo users. */
const destination=process.argv[2];
if(!destination) throw new Error('Usage: tsx src/export-communities.ts /path/to/communities.sql');
const quote=(value:string)=>`'${value.replaceAll("'","''")}'`;
const statements=COMMUNITIES.map(c=>`INSERT INTO communities (id,slug,name,official,department,lat,lng) VALUES (${[c.slug,c.slug,c.name,c.official,c.department].map(quote).join(',')},${c.lat},${c.lng}) ON CONFLICT(id) DO UPDATE SET name=excluded.name,official=excluded.official,department=excluded.department,lat=excluded.lat,lng=excluded.lng;`);
await writeFile(destination,'-- Public Haiti community reference data only; no users or operational records.\n'+statements.join('\n')+'\n',{flag:'wx'});
console.log(`Wrote ${COMMUNITIES.length} community reference records; no database was read or modified.`);
