import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateProductionConfig } from './production-config.mjs';
const template=JSON.parse(await readFile(new URL('../apps/api/wrangler.production.example.json',import.meta.url),'utf8'));
function valid(){const c=structuredClone(template);c.d1_databases[0].database_id='12345678-1234-4234-8234-123456789abc';return c;}
test('rejects placeholder or missing production database IDs',()=>{
  assert.throws(()=>validateProductionConfig(template),/real production/);
  const c=valid();c.d1_databases[0].database_id='00000000-0000-0000-0000-000000000000';assert.throws(()=>validateProductionConfig(c),/real production/);
});
test('requires private and public photo storage to have distinct bindings',()=>{
  const c=valid();c.r2_buckets[1].bucket_name=c.r2_buckets[0].bucket_name;assert.throws(()=>validateProductionConfig(c),/Separate/);
});
test('rejects wrong API routing, alternate preview hosts and inline secrets',()=>{
  for(const mutate of [c=>c.vars.APP_URL='http://api.lakay.app',c=>c.workers_dev=true,c=>c.preview_urls=true,c=>c.vars.AUTH_SECRET='do-not-store-me',c=>c.vars.ICONE_PAY_API_KEY='do-not-store-me',c=>c.vars.ICONE_PAY_MODE='test',c=>delete c.triggers,c=>c.secrets.required=c.secrets.required.filter(k=>k!=='ICONE_PAY_SIGNING_SECRET')]){const c=valid();mutate(c);assert.throws(()=>validateProductionConfig(c));}
});
test('accepts an explicit production resource configuration without mutating the template',()=>{
  const c=valid();c.vars.WEB_APP_URL='https://lakay.app';assert.equal(validateProductionConfig(c),c);assert.equal(template.d1_databases[0].database_id,'REPLACE_WITH_PRODUCTION_D1_ID');
});
