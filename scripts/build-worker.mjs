import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildTarget,targets} from './build/targets.mjs';

const root=fileURLToPath(new URL('../dist/',import.meta.url));
const args=process.argv.slice(2);
if(!args.length){
  for(const target of targets)await buildTarget(target,resolve(root,target.folder));
}else{
  const [flag,path]=args;
  const target=targets.find(t=>t.flag===flag);
  if(args.length!==2||!target||!path)throw Error('Use '+targets.map(t=>t.flag+' <path>').join(', ')+' or no arguments');
  await buildTarget(target,resolve(path));
}
