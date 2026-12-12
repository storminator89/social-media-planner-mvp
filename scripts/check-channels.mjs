// Public, self-contained channel tests. Never load a provider .env or a live deployment.
import {spawnSync} from 'node:child_process';
import {existsSync,readdirSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const browser=process.argv[2]==='--browser';
if(process.argv.length!==(browser?3:2)) throw Error('Use npm run test:channels or npm run test:channels:browser');
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.startsWith('TAKT_') &&
  !/^(?:META|X|SOCIAL)_QA_(?:MEDIA_)?WORKER$/.test(key)));
function run(args) {
  const result=spawnSync(process.execPath,args,{cwd:root,env,stdio:'inherit'});
  if(result.error) throw result.error;
  return result.status===0;
}
const entries=dir=>readdirSync(join(root,dir)).sort().map(file=>dir+'/'+file);
if (!run(['scripts/build-worker.mjs'])) process.exit(1);

if (!browser) {
  const suites=['automation','bluesky','mastodon','meta','oauth','providers','setup','social',
    'worker','x','youtube','youtube-data','youtube-oauth'];
  const files=[
    'tests/data/channel-media.test.mjs','tests/data/video-media.test.mjs',
    'tests/workspaces/channel-video.test.mjs','tests/workspaces/channel-media.test.mjs',
    'tests/ui/automation.test.mjs','tests/ui/meta.test.mjs','tests/ui/continue-composer.test.mjs','tests/ui/composer-presentation.test.mjs','tests/ui/workspace-lifecycle.test.mjs',
    ...entries('tests').filter(path=>/^tests\/(?:instagram-|mastodon-|oauth-|provider-|x-ui|youtube-).*\.test\.mjs$/.test(path)),
    ...suites.flatMap(dir=>entries('tests/'+dir)).filter(path=>path.endsWith('.test.mjs')),
    ...entries('tests/ui').filter(path=>/^tests\/ui\/(?:channel-media-|channel-workspace|channel-queue|channel-text-review|composer-accounts|composer-direct-review|composer-login|connections|editor-timing|schedule-feedback|facebook-|home-|hosted-accounts|image-only-planning|linkedin-|manual-publication|mastodon-|pinterest-|planner-search|preview-empty-channel|provider-|publication-journal|queue-|reddit-|social-|studio-drafts|tiktok-|workspace-channel-video|youtube-).*\.test\.mjs$/.test(path))
  ];
  if(!run(['--test','--test-concurrency=3',...files])) process.exitCode=1;
} else {
  let moduleURL=env.SOCIAL_QA_PLAYWRIGHT;
  if (!moduleURL) {
    try { moduleURL=import.meta.resolve('playwright'); }
    catch {
      const provided='/opt/codex/cua_node/lib/node_modules/playwright/index.mjs';
      if (existsSync(provided)) moduleURL=pathToFileURL(provided).href;
      else throw Error('Install Playwright or set SOCIAL_QA_PLAYWRIGHT to its entry file.');
    }
  } else if (!moduleURL.startsWith('file:')) moduleURL=pathToFileURL(resolve(root,moduleURL)).href;
  const {chromium}=await import(moduleURL);
  const executable=env.SOCIAL_QA_CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':chromium.executablePath());
  if(!existsSync(executable)) throw Error('Install Chromium or set SOCIAL_QA_CHROMIUM to the browser executable.');
  const ffmpeg=spawnSync(env.SOCIAL_QA_FFMPEG||'ffmpeg',['-version'],{env,stdio:'ignore'});
  if(ffmpeg.status!==0) throw Error('Install FFmpeg or set SOCIAL_QA_FFMPEG to the FFmpeg executable.');
  Object.assign(env,{SOCIAL_QA_CHROMIUM:executable,META_QA_CHROMIUM:executable,
    SOCIAL_QA_PLAYWRIGHT:moduleURL,X_QA_PLAYWRIGHT:moduleURL,META_QA_PLAYWRIGHT:moduleURL});
  const failed=[];
  const files=entries('tests').filter(path=>path.endsWith('-browser.mjs'));
  for(const file of files) {
    console.log('\n'+file);
    if(!run([file])) failed.push(file);
  }
  console.log('\n'+(files.length-failed.length)+'/'+files.length+' browser suites passed.');
  if(failed.length) {
    console.error(failed.join('\n'));
    process.exitCode=1;
  }
}
