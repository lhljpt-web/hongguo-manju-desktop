import {_electron as electron} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';
const output=path.resolve(process.env.QA_OUTPUT||`outputs/search-qa-${Date.now()}`);await mkdir(output,{recursive:true});
let app,page;const report={passed:false,events:[]};
try{
 app=await electron.launch({executablePath:process.env.QA_EXECUTABLE||path.resolve('release/win-unpacked/红果漫剧桌面版.exe'),args:[],env:{...process.env,HONGGUO_TEST_DATA:path.join(output,'profile')}});page=await app.firstWindow();
 await page.waitForSelector('.work-card',{timeout:60000});
 const query=process.env.QA_SEARCH_TERM||'末世';
 await page.getByRole('textbox',{name:'搜索漫剧名称'}).fill(query);
 await page.getByRole('button',{name:'搜索',exact:true}).click();
 await page.getByRole('heading',{name:`“${query}”的搜索结果`,exact:true}).waitFor();
 await page.getByRole('button',{name:'剧集目录',exact:true,pressed:true}).waitFor({timeout:6000});
 await page.waitForSelector('.catalog-page:not(.discover-page) :is(.work-card,.error-state,.empty-state)',{timeout:60000});
 if(await page.locator('.error-state,.empty-state').count())throw Error(await page.locator('.error-state,.empty-state').first().innerText());
 await page.waitForFunction(()=>[...document.querySelectorAll('.work-grid .work-card img')].some(img=>img.naturalWidth>0),null,{timeout:12000});
 await page.screenshot({path:path.join(output,'first-page.png')});
 const titles=await page.locator('.work-grid .work-card h3').allTextContents();assert.ok(titles.length>0);
 report.events.push({step:'search-first-page',query,count:titles.length});
 await page.getByRole('button',{name:'发现更多',exact:true}).click();
 await page.waitForFunction(n=>document.querySelectorAll('.work-grid .work-card').length>n||document.querySelector('.load-more [role=alert]'),titles.length,{timeout:60000});
 const error=page.locator('.load-more [role=alert]');
 if(await error.count()){
  assert.deepEqual(await page.locator('.work-grid .work-card h3').allTextContents(),titles);
  throw Error(await error.innerText());
 }
 const more=await page.locator('.work-grid .work-card h3').allTextContents();assert.deepEqual(more.slice(0,titles.length),titles);
 const covers=await page.locator('.work-grid .work-card img').evaluateAll(images=>images.filter(img=>img.naturalWidth>0).length);
 assert.ok(covers>0,'search results include covers');
 report.events.push({step:'directory-ui-pagination',before:titles.length,after:more.length,covers,titles});
 if(process.env.QA_DEEP_SEARCH){
  while(await page.locator('.load-more .batch-remaining').count())await page.getByRole('button',{name:'发现更多',exact:true}).click();
  const cards=page.locator('.work-grid .work-card h3');
  const batch=await cards.allTextContents();
  assert.deepEqual(batch.slice(0,more.length),more);
  if(await page.locator('.load-more button').count()){
   await page.locator('.load-more button').click();
   await page.waitForFunction(n=>document.querySelectorAll('.work-grid .work-card').length>n||document.querySelector('.load-more [role=alert],.search-end'),batch.length,{timeout:60000});
   assert.equal(await error.count(),0);
   assert.ok(await cards.count()>batch.length,'the next network batch must add distinct works for this broad query');
   assert.deepEqual((await cards.allTextContents()).slice(0,batch.length),batch);
   report.events.push({step:'next-server-batch',before:batch.length,after:await cards.count(),notice:await page.locator('.search-end').allTextContents()});
  }
 }
 await page.locator('.work-grid .work-card').first().click();
 if(!process.env.QA_SEARCH_ONLY)await page.waitForFunction(()=>{const v=document.querySelector('video');return v&&!v.paused&&v.currentTime>.3&&v.webkitDecodedFrameCount>0&&v.webkitAudioDecodedByteCount>0},{},{timeout:120000});
 else await page.locator('.detail-heading h1').waitFor({timeout:60000});
 const title=await page.locator('.detail-heading h1').innerText();assert.equal(title,titles[0]);report.events.push({step:process.env.QA_SEARCH_ONLY?'searched-work-opens-correct-detail':'searched-work-opens-and-plays',title,...(!process.env.QA_SEARCH_ONLY?await page.locator('video').evaluate(v=>({duration:v.duration,frames:v.webkitDecodedFrameCount,audioBytes:v.webkitAudioDecodedByteCount})): {})});
 await page.screenshot({path:path.join(output,'search-playback.png')});report.passed=true;
}catch(e){report.failure=e.message;if(page)report.text=await page.locator('body').innerText().catch(()=>undefined);process.exitCode=1}
finally{if(app)await app.close();await writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report))}
