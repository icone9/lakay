import { readFile, writeFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const apiRoot=fileURLToPath(new URL('../apps/api/',import.meta.url));
const destination=resolve(apiRoot,'wrangler.production.json');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validateProductionConfig(c) {
  const db=c.d1_databases?.find(b=>b.binding==='DB');
  if(!db||!uuid.test(db.database_id)||/^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(db.database_id)) throw new Error('A real production D1 database_id is required.');
  if(c.vars?.NODE_ENV!=='production'||c.vars.APP_URL!=='https://api.lakay.app') throw new Error('Production must use NODE_ENV=production and https://api.lakay.app.');
  if(c.workers_dev!==false||c.preview_urls!==false) throw new Error('Alternate Worker preview hosts must be disabled.');
  if(!c.routes?.some(r=>r.custom_domain===true&&r.pattern==='api.lakay.app')) throw new Error('The api.lakay.app custom domain route is required.');
  const photos=c.r2_buckets?.find(b=>b.binding==='PHOTOS'),receipts=c.r2_buckets?.find(b=>b.binding==='RECEIPTS');
  if(!photos?.bucket_name||!receipts?.bucket_name||photos.bucket_name===receipts.bucket_name) throw new Error('Separate PHOTOS and private RECEIPTS buckets are required.');
  for(const key of ['AUTH_SECRET','TWILIO_ACCOUNT_SID','TWILIO_AUTH_TOKEN','TWILIO_FROM','BEEPER_PROJECT_ID','BEEPER_SERVER_KEY','ICONE_PAY_API_KEY','ICONE_PAY_SIGNING_SECRET']) {
    if(Object.hasOwn(c.vars,key)||!c.secrets?.required?.includes(key)) throw new Error(`${key} must be a required Worker secret, never a config variable.`);
  }
  if(!c.triggers?.crons?.length) throw new Error('The daily cron (subscription renewals) is required.');
  if(c.vars.ICONE_PAY_MODE!==undefined&&c.vars.ICONE_PAY_MODE!=='live') throw new Error('Production takes real payments: ICONE_PAY_MODE must be live or unset.');
  if(c.vars.WEB_APP_URL) { const u=new URL(c.vars.WEB_APP_URL);if(u.protocol!=='https:'||u.origin!==c.vars.WEB_APP_URL) throw new Error('WEB_APP_URL must be an HTTPS origin.'); }
  return c;
}
async function main() {
  const args=process.argv.slice(2);
  if(args.includes('--check')) {
    validateProductionConfig(JSON.parse(await readFile(destination,'utf8')));
    console.log('Production configuration passes local checks. Remote resources, private bucket access and secrets still require verification.');return;
  }
  const values={};for(let i=0;i<args.length;i+=2) { if(!['--database-id','--account-id','--web-url','--photos-bucket','--receipts-bucket'].includes(args[i])||!args[i+1]) throw new Error('Use --database-id UUID [--account-id ID] [--web-url HTTPS_ORIGIN] [--photos-bucket NAME] [--receipts-bucket NAME], or --check.');values[args[i]]=args[i+1]; }
  const c=JSON.parse(await readFile(resolve(apiRoot,'wrangler.production.example.json'),'utf8'));
  c.d1_databases[0].database_id=values['--database-id']??'';
  if(values['--account-id']) { if(!/^[a-f0-9]{32}$/i.test(values['--account-id']))throw new Error('Invalid Cloudflare account ID.');c.account_id=values['--account-id']; }
  if(values['--web-url'])c.vars.WEB_APP_URL=values['--web-url'];
  if(values['--photos-bucket'])c.r2_buckets[0].bucket_name=values['--photos-bucket'];
  if(values['--receipts-bucket'])c.r2_buckets[1].bucket_name=values['--receipts-bucket'];
  validateProductionConfig(c);
  try { await access(destination);throw new Error('Production config already exists; edit it deliberately and run --check.'); } catch(e) {if(e.code!=='ENOENT')throw e;}
  await writeFile(destination,JSON.stringify(c,null,2)+'\n',{flag:'wx'});
  console.log('Created apps/api/wrangler.production.json with resource identifiers only; no deployment or secret changes performed.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) main().catch(e=>{console.error(e.message);process.exitCode=1;});
