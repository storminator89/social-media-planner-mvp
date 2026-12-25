import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {closeSync,constants,fstatSync,mkdtempSync,openSync,readFileSync,readdirSync,readlinkSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseEnv} from 'node:util';
import {guideContent} from '../../public/account-guide-content.js';

function readTemplate(path){
  const fd=openSync(path,constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {return {stats:fstatSync(fd),body:readFileSync(fd,'utf8')};}
  finally {closeSync(fd);}
}

const cli=fileURLToPath(new URL('../../scripts/account-template.mjs',import.meta.url));
const origin='https://private-setup.example',site='private-site-462',ambient='ambient-secret-3847';
const channels=['facebook','instagram','linkedin','youtube','bluesky','mastodon','threads','tiktok','pinterest','reddit','x'];
const delivery=['META_PUBLISHING','META_INSTAGRAM_MEDIA_PUBLIC','LINKEDIN_PUBLISHING','YOUTUBE_PRIVATE_UPLOAD',
  'BLUESKY_OAUTH_PUBLISHING','MASTODON_PUBLISHING','THREADS_PUBLISHING','TIKTOK_UPLOAD','PINTEREST_PUBLISHING','REDDIT_PUBLISHING'];
const args=(out='.dev.vars')=>['--origin',origin,'--site',site,'--out',out];

function temporary(t,parent=tmpdir()) {
  const dir=mkdtempSync(join(parent,'takt-template-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}

function invoke(dir,argv,ok=false) {
  const result=spawnSync(process.execPath,[cli,...argv],{cwd:dir,encoding:'utf8',timeout:15000,
    env:{TAKT_META_APP_SECRET:ambient,TAKT_SOCIAL_KEYRING_JSON:ambient,TAKT_X_ENABLED:'true'}});
  assert.ifError(result.error);
  assert.equal(result.signal,null);
  const output=result.stdout+result.stderr;
  for (const hidden of [site,ambient,dir,'never-print','activeKeyId',...argv.filter(arg=>arg.startsWith('http'))]) {
    assert.ok(!output.includes(hidden),'CLI exposed an argument or setting');
  }
  assert.ok(!/[A-Za-z0-9+/]{43}=/.test(output),'CLI exposed a generated key');
  assert.equal(result.status===0,ok,'unexpected CLI exit status '+result.status);
  return output;
}

function create(dir,out,options=[]) {
  const output=invoke(dir,[...args(out),...options],true);
  const path=join(dir,out),{stats,body}=readTemplate(path);
  assert.ok(stats.isFile());
  assert.equal(stats.mode&0o777,0o600);
  assert.ok(!body.includes(ambient));
  const env=parseEnv(body);
  assert.equal(env.TAKT_SITE_ID,site);
  assert.equal(env.TAKT_SITE_ORIGIN,origin);
  const rings=new Map();
  for (const [name,value] of Object.entries(env)) {
    if (!name.endsWith('_KEYRING_JSON')) continue;
    const {activeKeyId,keys}=JSON.parse(value);
    assert.deepEqual(Object.keys(keys),[activeKeyId]);
    const key=keys[activeKeyId],bytes=Buffer.from(key,'base64');
    assert.equal(bytes.length,32);
    assert.ok(bytes.toString('base64')===key);
    assert.ok(!output.includes(key),'CLI exposed a generated key');
    rings.set(name,key);
  }
  return {env,rings};
}

test('all eleven accounts use fresh private AES-256 keys per role and invocation',t=>{
  const dir=temporary(t);
  const first=create(dir,'.dev.vars');
  const second=create(dir,'.dev.vars.Stage_2-test',['--delivery']);
  const expected=['BLUESKY','MASTODON','META','SOCIAL','TOKEN','X'].map(role=>'TAKT_'+role+'_KEYRING_JSON');
  for (const {env,rings} of [first,second]) {
    assert.deepEqual([...rings.keys()].sort(),expected);
    for (const id of channels) for (const key of guideContent(id).keys) assert.ok(Object.hasOwn(env,key),key);
    assert.equal(env.TAKT_X_ENABLED,'false');
    assert.notEqual(env.TAKT_YOUTUBE_PUBLIC_UPLOAD_ENABLED,'true');
    for (const key of ['TAKT_LINKEDIN_CONFIGURATION','TAKT_YOUTUBE_CONFIGURATION','TAKT_X_ACCESS_POLICY']) {
      const contract=JSON.parse(env[key]);
      for (const [flag,value] of Object.entries(contract)) {
        if (/^(?:reviewed|approved|apiCostsApproved|profileAccess|storeCredentials)/.test(flag)) assert.equal(value,false,flag);
      }
    }
  }
  assert.equal(new Set([...first.rings.values(),...second.rings.values()]).size,12);
  for (const flag of delivery) {
    const key='TAKT_'+flag+'_ENABLED';
    assert.equal(first.env[key],'false',key);
    assert.equal(second.env[key],'true',key);
  }
  assert.deepEqual(readdirSync(dir).sort(),['.dev.vars','.dev.vars.Stage_2-test']);
});

test('a subset includes only the selected account settings and their shared keyrings',t=>{
  const dir=temporary(t);
  for (const [ids,viaFacebook] of [
    [['instagram'],false],[['instagram'],true],[['facebook'],false],[['linkedin','youtube'],false],
    [['threads','tiktok','reddit','pinterest'],false],[['mastodon','bluesky'],false],[['x'],false]
  ]) {
    const out='.dev.vars.'+ids[0]+(viaFacebook?'-meta':'');
    const {env}=create(dir,out,['--delivery',...(viaFacebook?['--via-facebook']:[]),...ids]);
    const wanted=new Set(['TAKT_SITE_ID','TAKT_SITE_ORIGIN']);
    for (const id of ids) {
      for (const key of guideContent(id,viaFacebook?'facebook':'direct').keys) wanted.add(key);
    }
    assert.deepEqual(Object.keys(env).sort(),[...wanted].sort());
    if (ids.includes('instagram')) {
      assert.equal(env.TAKT_META_ENABLED,'true');
      assert.equal(env.TAKT_META_INSTAGRAM_MEDIA_PUBLIC_ENABLED,'true');
      assert.equal(env.TAKT_META_PUBLISHING_ENABLED,'true');
      assert.equal(env.TAKT_INSTAGRAM_LOGIN_ENABLED,viaFacebook?undefined:'true');
      assert.equal(Object.hasOwn(env,'TAKT_META_CONFIGURATION'),viaFacebook);
    }
  }
});

test('missing, duplicate, malformed and incompatible arguments fail before creating any file',t=>{
  const dir=temporary(t),base=args();
  for (const argv of [
    [],base.slice(2),[...base.slice(0,2),...base.slice(4)],base.slice(0,4),base.slice(0,5),
    [...base,'--origin',origin],[...base,'--site',site],[...base,'--out','.dev.vars.other'],
    [...base,'--delivery','--delivery'],[...base,'--via-facebook','--via-facebook','instagram'],
    [...base,'--via-facebook','facebook'],[...base,'threads','threads'],[...base,'never-print'],
    [...base,'--never-print'],[...base.slice(0,3),'bad\nTAKT_X_ENABLED=true',...base.slice(4)],
    [...base.slice(0,3),'a'.repeat(101),...base.slice(4)],
    ...['.env','.dev.vars.','.dev.vars.example.json','.dev.vars.bad value','never-print'].map(args)
  ]) {
    invoke(dir,argv);
    assert.deepEqual(readdirSync(dir),[]);
  }
});

test('only canonical public HTTPS origins are allowed and bad values are never echoed',t=>{
  const dir=temporary(t);
  for (const invalid of ['http://site.example','https://127.0.0.1','https://localhost','https://service.local',
    'https://never-print@site.example','https://site.example:8443','https://site.example/',
    'https://site.example/?code=never-print','https://site.example#never-print']) {
    invoke(dir,['--origin',invalid,...args().slice(2)]);
    assert.deepEqual(readdirSync(dir),[]);
  }
});

test('exclusive creation preserves existing files, symlinks and missing symlink targets',t=>{
  const dir=temporary(t),file=join(dir,'.dev.vars'),sentinel='never-print';
  writeFileSync(file,sentinel,{mode:0o640});
  const original=readTemplate(file).stats;
  invoke(dir,args(file));
  for (const [name,target] of [['.dev.vars.link','.dev.vars'],['.dev.vars.dangling','absent']]) {
    const link=join(dir,name);
    symlinkSync(target,link);
    invoke(dir,args(link));
    assert.equal(readlinkSync(link),target);
  }
  assert.deepEqual(readdirSync(dir).sort(),['.dev.vars','.dev.vars.dangling','.dev.vars.link']);
  const {body,stats:after}=readTemplate(file);
  assert.equal(body,sentinel);
  for (const key of ['ino','mode','mtimeMs']) assert.equal(after[key],original[key]);
});

test('a symlink cannot turn a project subdirectory into an allowed output directory',t=>{
  const dir=temporary(t);
  const inside=temporary(t,fileURLToPath(new URL('./',import.meta.url)));
  symlinkSync(inside,join(dir,'alias'),'dir');
  for (const out of [join(inside,'.dev.vars'),join('alias','.dev.vars')]) {
    invoke(dir,args(out));
    assert.deepEqual(readdirSync(inside),[]);
  }
});
