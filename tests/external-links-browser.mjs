// Run after npm run build. A real network hop between two loopback origins
// lets Chromium add Sec-Fetch-* itself. No provider traffic or login required.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import worker from '../dist/server/index.js';
const {chromium}=await import(process.env.SOCIAL_QA_PLAYWRIGHT||'/opt/codex/cua_node/lib/node_modules/playwright/index.mjs');
const browser=await chromium.launch({executablePath:process.env.SOCIAL_QA_CHROMIUM||'/usr/bin/chromium',
  args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=EXCLUDE 127.0.0.1, MAP localhost 127.0.0.1, MAP * ~NOTFOUND']});
const paths=['/','/comments.html?provider=facebook','/performance.html?provider=linkedin&days=30','/api/planner/state'];
const seen=[];
const server=createServer(async(req,res)=>{
  const port=server.address().port;
  if(req.headers.host==='localhost:'+port){
    res.writeHead(200,{'Content-Type':'text/html'});
    return res.end(paths.map((path,i)=>'<a href="http://127.0.0.1:'+port+path+'">Open '+i+'</a>').join(' '));
  }
  if(!paths.includes(req.url)||req.headers['sec-fetch-dest']!=='document'){
    res.writeHead(404);
    return res.end();
  }
  seen.push(req.headers['sec-fetch-site']);
  const request=new Request('https://planner.example'+req.url,{headers:{...req.headers,'oai-authenticated-user-id':'alice'}});
  const result=await worker.fetch(request,{DB:{prepare(){throw Error()},batch(){throw Error()}}});
  res.writeHead(result.status,{'Content-Type':result.headers.get('Content-Type')});
  res.end(await result.text());
});
try{
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const page=await browser.newPage({javaScriptEnabled:false});
  page.setDefaultTimeout(7500);
  for(const [i,path] of paths.entries()){
    await page.goto('http://localhost:'+server.address().port);
    const [response]=await Promise.all([page.waitForNavigation(),page.getByText('Open '+i).click()]);
    assert.equal(response.status(),path.startsWith('/api/')?403:200,path);
    assert.deepEqual(seen,Array(i+1).fill('cross-site'));
    console.log(path,seen.at(-1),response.status());
  }
}finally{await browser.close();server.close()}
