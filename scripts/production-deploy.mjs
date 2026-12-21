import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { validateProductionConfig } from './production-config.mjs';
const root=fileURLToPath(new URL('../apps/api/',import.meta.url));
try {
  const config=resolve(root,'wrangler.production.json');
  validateProductionConfig(JSON.parse(await readFile(config,'utf8')));
  const dry=process.argv.includes('--dry-run');
  if(process.argv.slice(2).some(a=>a!=='--dry-run'))throw new Error('Only --dry-run is supported.');
  const result=spawnSync(resolve(root,'node_modules/.bin/wrangler'),['deploy','--config',config,...(dry?['--dry-run']:[])],{cwd:root,stdio:'inherit'});
  if(result.error)throw result.error;process.exitCode=result.status??1;
} catch(e) {console.error(e.message);process.exitCode=1;}
