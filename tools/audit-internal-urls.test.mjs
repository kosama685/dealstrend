import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const script=fileURLToPath(new URL('./audit-internal-urls.mjs',import.meta.url));
test('travel chrome is accepted only when the loader exists and both placeholders are present',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'sm-url-audit-'));
 try {
 const write=(name,data)=>{const target=path.join(root,name);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,data);};
 const audit=()=>spawnSync(process.execPath,[script,'--strict'],{cwd:root,encoding:'utf8'});
 const shell='<div id="sm-chrome-header"></div><div id="sm-chrome-footer"></div><script src="/travel/assets/js/chrome-travel.js?v=1"></script>';
 write('travel/index.html',shell);write('travel/assets/js/chrome-travel.js','');
 assert.equal(audit().status,0);
 write('travel/index.html',shell.replace('sm-chrome-footer','other'));
 assert.equal(audit().status,1);
 write('travel/index.html',shell);fs.unlinkSync(path.join(root,'travel/assets/js/chrome-travel.js'));
 assert.equal(audit().status,1);
 write('travel/assets/js/chrome-travel.js','');write('travel/index.html',shell+'<script src="/missing.mjs"></script>');
 assert.equal(audit().status,1);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
