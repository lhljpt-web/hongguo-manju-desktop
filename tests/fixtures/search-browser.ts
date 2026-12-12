import {app,BrowserWindow,session} from 'electron';
import assert from 'node:assert/strict';
import {SearchBrowser} from '../../src/main/search-browser';

const [scenario,profile]=process.argv.slice(2);
app.setPath('userData',profile);
const origin='https://hongguoduanju.com';
const input=new URL('/api/search/result?query=%E6%9C%AB%E4%B8%96&page=2',origin);
const body=JSON.stringify({searchList:[{id:'fixture-result'}],pageNum:2});

app.whenReady().then(async()=>{
 const anchor=new BrowserWindow({show:false});
 const browser=new SearchBrowser();
 const windows:BrowserWindow[]=[];
 const debuggers:Electron.Debugger[]=[];
 app.on('browser-window-created',(_event,window)=>{windows.push(window);debuggers.push(window.webContents.debugger)});
 const pages:string[]=[],requests:string[]=[];
 const statuses=scenario==='502-200'||scenario==='queue'||scenario==='close-retry'?[502,200,200]:scenario==='502-502'?[502,502]:[Number(scenario)||200];
 const browserSession=session.fromPartition('persist:official-search');
 // Intercept at the network boundary; the real hidden windows, CDP events and queue run unchanged.
 browserSession.protocol.handle('https',request=>{
  const url=new URL(request.url);
  if(url.pathname.startsWith('/search/')){
   pages.push(url.href);
   const result=new URL(input.href);result.searchParams.set('query',decodeURIComponent(url.pathname.slice('/search/'.length)));
   if(scenario==='pagination'&&!url.search){
    result.searchParams.delete('page');
    return new Response(`<script>
     fetch(${JSON.stringify(result.href)}).then(r=>r.text()).then(()=>setTimeout(()=>{
      const link=document.createElement('a'); link.href='?page=2';
      link.onclick=event=>{event.preventDefault();fetch(${JSON.stringify(input.href)})};
      document.body.append(link);
     },100))
    </script><body></body>`,{headers:{'Content-Type':'text/html'}});
   }
   const unrelated=scenario==='unmatched-502'?`await fetch('/api/search/result?query=other&page=2');await fetch('/api/search/result?query=${encodeURIComponent('末世')}&page=1');`:'';
   return new Response(`<script>(async()=>{${unrelated}await fetch(${JSON.stringify(result.href)})})()</script>`,{headers:{'Content-Type':'text/html'}});
  }
  if(url.pathname===input.pathname){
   if(scenario==='unmatched-502'&&(url.searchParams.get('query')!==input.searchParams.get('query')||url.searchParams.get('page')!=='2'))return new Response('unrelated',{status:502});
   requests.push(url.href);
   if(scenario==='close-retry'&&requests.length===2)browser.close();
   if(scenario==='pagination')return new Response(url.searchParams.has('page')?body:'first',{status:pages.length===1?200:403});
   return new Response(body,{status:statuses[Math.min(requests.length-1,statuses.length-1)],headers:{'Content-Type':'application/json'}});
  }
  return new Response('',{status:404});
 });
 try{
  if(scenario==='pagination'){
   const first=new URL(input);first.searchParams.delete('page');
   assert.equal(await browser.read(first),'first');
   assert.equal(await browser.read(input),body);
   assert.deepEqual(requests,[first.href,input.href]);
   assert.equal(pages.length,1);
   assert.equal(windows.length,1);
   browser.close();
   assert.ok(windows[0].isDestroyed());
   return;
  }
  if(scenario==='queue'){
   const second=new URL(input.href);second.searchParams.set('query','下一项');
   assert.deepEqual(await Promise.all([browser.read(input),browser.read(second)]),[body,body]);
   assert.deepEqual(requests,[input.href,input.href,second.href]);
  }else if(scenario==='close-retry'){
   await assert.rejects(browser.read(input),{code:'CANCELLED'});
   await assert.rejects(browser.read(input),{code:'CANCELLED'});
  }else if(scenario==='502-502'||scenario==='403'||scenario==='500'){
   const status=statuses[0];
   await assert.rejects(browser.read(input),{code:'SEARCH_UNAVAILABLE',message:status===403?'官网搜索暂时拒绝请求或需要人工验证，请稍后重试。':`官网搜索暂不可用（HTTP ${status}）`});
  }else assert.equal(await browser.read(input),body);
  const count=scenario==='queue'?3:scenario.startsWith('502-')||scenario==='close-retry'?2:1;
  assert.equal(requests.length,count,'only a matching first 502 may retry once');
  assert.equal(windows.length,count,'each attempt must create a fresh browser window');
  assert.equal(pages.length,count,'each attempt must run the full search page');
  assert.deepEqual(requests.slice(0,scenario==='queue'?2:count),Array(scenario==='queue'?2:count).fill(input.href),'preserve search parameters');
  for(const page of pages)assert.equal(new URL(page).searchParams.get('page'),'2');
  browser.close();
  for(const window of windows)assert.equal(window.isDestroyed(),true,'shutdown closes retained search page');
  for(const network of debuggers)assert.equal(network.listenerCount('message'),0,'finished attempts must remove CDP listeners');
  console.log(JSON.stringify({scenario,attempts:count,passed:true}));
 }finally{browser.close();anchor.destroy();browserSession.protocol.unhandle('https')}
}).then(()=>app.exit(0)).catch(error=>{console.error(error);app.exit(1)});
