import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {exampleEnv} from './fixture.mjs';

const cli=fileURLToPath(new URL('../../scripts/check-setup.mjs',import.meta.url));
const call=(args,env={})=>{
  const result=spawnSync(process.execPath,[cli,...args],{env,encoding:'utf8',timeout:15000});
  assert.equal(result.error,undefined);
  assert.doesNotMatch(result.stdout+result.stderr,/sensitive-value|client-secret-marker|fixture-\w+-secret|not-for-output/);
  return result;
};
test('callback helper needs no secrets and computes both Mastodon consent paths',()=>{
  const output=call(['--callbacks','https://team.example','--json','facebook','instagram','mastodon']);
  assert.equal(output.status,0);
  const paths=JSON.parse(output.stdout).callbacks;
  assert.equal(Object.keys(paths).length,3);
  assert.deepEqual(paths.facebook,['https://team.example/api/providers/meta/oauth/callback']);
  assert.deepEqual(paths.instagram,['https://team.example/api/providers/instagram/oauth/callback']);
  assert.deepEqual(paths.mastodon,['https://team.example/api/providers/mastodon/oauth/callback',
    'https://team.example/api/providers/mastodon/publishing/oauth/callback']);
});
test('dotenv file is data, never executed, and never merged with ambient credentials',t=>{
  const dir=mkdtempSync(join(tmpdir(),'takt-setup-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'.dev.vars'),env=exampleEnv();
  delete env.TAKT_META_APP_SECRET;
  env.NODE_OPTIONS='--not-for-output';
  env.TAKT_INSTAGRAM_CLIENT_SECRET='client-secret-marker';
  writeFileSync(file,Object.entries(env).map(([key,value])=>key+"='"+value+"'").join('\n'),{mode:0o600});
  const result=call(['--file',file,'--json','instagram','facebook'],exampleEnv());
  assert.equal(result.status,1);
  const {offline,ok,channels}=JSON.parse(result.stdout);
  assert.equal(offline,true);
  assert.equal(ok,false);
  assert.equal(channels[0].login,true);
  assert.equal(channels[0].delivery,true);
  assert.equal(channels[1].login,false);
  assert.ok(channels[1].issues.includes('TAKT_META_APP_SECRET'));
});
test('login and delivery checks give different results for profile-only services',()=>{
  const env={...exampleEnv(),TAKT_THREADS_PUBLISHING_ENABLED:'false'};
  const profile=call(['threads'],env);
  assert.equal(profile.status,0);
  assert.match(profile.stdout,/Nur Anmeldung/);
  assert.match(profile.stdout,/TAKT_THREADS_PUBLISHING_ENABLED/);
  assert.equal(call(['threads','--require-delivery'],env).status,1);
  assert.equal(call(['threads','--require-delivery'],exampleEnv()).status,0);
});
test('free X remains manual and a requested but unapproved API login fails',()=>{
  const env={TAKT_SITE_ORIGIN:'https://planner.example'};
  const manual=call(['x'],env);
  assert.equal(manual.status,0);
  assert.match(manual.stdout,/X-Editor ohne API/);
  assert.equal(call(['x','--require-delivery'],env).status,1);
  const incomplete=call(['x'],{...env,TAKT_X_ENABLED:'true'});
  assert.equal(incomplete.status,1);
  assert.match(incomplete.stdout,/TAKT_X_ACCESS_POLICY/);
});
test('invalid input fails without exposing command arguments, values, or file paths',()=>{
  for(const args of [['--callbacks','https://team.example/?sensitive-value'],['--file','/missing/not-for-output'],
    ['sensitive-value'],['--callbacks','https://site.example','--file','.dev.vars']]){
    assert.equal(call(args).status,2);
  }
  assert.equal(call(['linkedin'],{TAKT_SITE_ORIGIN:'https://sensitive-value@planner.example'}).status,1);
});
