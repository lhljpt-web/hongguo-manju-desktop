import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {_electron as electron} from 'playwright-core';
import {build} from 'esbuild';

const output = path.resolve('outputs/player-navigation-qa-' + Date.now());
await mkdir(output, {recursive: true});
const fixture = path.join(output, 'fixture.mp4');
execFileSync(path.resolve('runtime-bundle/ffmpeg.exe'), [
  '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=blue:s=640x360:r=24', '-f', 'lavfi', '-i', 'sine=frequency=440',
  '-t', '35', '-c:v', 'libx264', '-c:a', 'aac', '-movflags', '+faststart', fixture,
], {windowsHide: true});

const works = ['长夜归途', '山海回信'].map((title, index) => ({
  id: String(90000000 + index), title, cover: '', description: '本地播放器验收', total: 3,
  episodes: [1, 2, 3].map(order => ({id: String(100000000 + index * 10 + order), order, duration: 35})),
}));
const preload = path.join(output, 'preload.cjs');
await writeFile(preload, [
  "const {contextBridge}=require('electron');",
  'const works=' + JSON.stringify(works) + ';',
  "const ok=data=>Promise.resolve({ok:true,data});",
  'const catalog={items:works,hasMore:false,nextOffset:works.length,label:"本地榜单",source:"fixture"};',
  'const buffer={status:"complete",total:3,ready:3,failed:0,message:""};',
  'let library={favorites:[],history:[]};',
  'contextBridge.exposeInMainWorld("desktop",{',
  'catalog:()=>ok(catalog),search:()=>ok(catalog),series:id=>ok(works.find(work=>work.id===id)),',
  'library:()=>ok(library),favorite:()=>ok(library),progress:value=>{library={...library,history:[{...value,updatedAt:Date.now()},...library.history.filter(old=>old.seriesId!==value.seriesId)]};return ok(library)},',
  'recommendations:id=>ok({seasons:[],similar:works.filter(work=>work.id!==id).map(work=>({work,reason:"本地样本"})),message:""}),',
  'playback:id=>ok({url:"manju-media://fixture/"+id,duration:35,episodeId:id,definition:"720p",availableQualities:["720p"]}),',
  'videoQuality:()=>ok(true),bufferEpisodes:()=>ok(buffer),bufferState:()=>ok(buffer),retryBuffer:()=>ok(buffer),',
  'cacheState:()=>ok({tasks:[]}),onBackground:()=>()=>{},onUpdate:()=>()=>{},updateState:()=>ok({status:"current",currentVersion:"0.1.6",message:""}),',
  '});',
].join('\n'));
const main = path.join(output, 'main.cjs');
await build({stdin: {resolveDir: process.cwd(), contents: [
  "const {app,BrowserWindow,net,protocol}=require('electron');",
  "const {configurePlaybackWindow}=require('./src/main/playback-window');",
  "protocol.registerSchemesAsPrivileged([{scheme:'manju-media',privileges:{standard:true,secure:true,stream:true,supportFetchAPI:true}}]);",
  'app.setPath("userData",' + JSON.stringify(path.join(output, 'profile')) + ');',
  'app.whenReady().then(()=>{',
  'protocol.handle("manju-media",()=>net.fetch(' + JSON.stringify(pathToFileURL(fixture).href) + '));',
  'const window=new BrowserWindow({width:1200,height:850,webPreferences:{preload:' + JSON.stringify(preload) + ',contextIsolation:true,nodeIntegration:false,sandbox:true}});',
  'configurePlaybackWindow(window);',
  'window.loadFile(' + JSON.stringify(path.resolve('dist/renderer/index.html')) + ');',
  '});',
  'app.on("window-all-closed",()=>app.quit());',
].join('\n')}, outfile: main, bundle: true, platform: 'node', format: 'cjs', external: ['electron'], logLevel: 'silent'});

let app;
let page;
let popup;
const checks = [];
const errors = [];
function checked(label) {
  checks.push(label);
  console.log(label);
}
async function launch() {
  app = await electron.launch({executablePath: path.resolve('node_modules/electron/dist/electron.exe'), args: [main]});
  page = await app.firstWindow();
  page.setDefaultTimeout(6000);
  page.on('pageerror', error => errors.push(error.message));
}
const button = name => page.getByRole('button', {name, exact: true});
const heading = name => page.getByRole('heading', {name, exact: true, level: 1});
const related = title => page.getByRole('region', {name: '漫剧相关推荐'}).getByRole('button', {name: new RegExp(title)});
const video = () => page.locator('.player video');
async function playing(episodeId) {
  await page.waitForFunction(id => {
    const video = document.querySelector('.player video');
    return video?.src.endsWith('/' + id) && !video.paused && video.currentTime > 0.1;
  }, episodeId, {timeout: 6000});
}
function playhead(time) {
  return page.waitForFunction(time => Math.abs(document.querySelector('.player video')?.currentTime - time) < 0.25, time, {timeout: 6000});
}

try {
  await launch();
  await page.getByRole('textbox', {name: '搜索漫剧名称'}).fill('本地样本');
  await button('搜索').click();
  await heading('“本地样本”的搜索结果').waitFor();
  await page.locator('.work-grid .work-card').filter({hasText: works[0].title}).click();
  await button('播放第2集').click();
  await playing(works[0].episodes[1].id);
  await video().evaluate(element => { element.currentTime = 9; });
  await page.waitForFunction(() => document.querySelector('.seek-range')?.value >= 9);
  await related(works[1].title).click();
  await heading(works[1].title).waitFor();
  await button('返回').click();
  await heading(works[0].title).waitFor();
  await playing(works[0].episodes[1].id);
  assert.ok(await video().evaluate(element => element.currentTime >= 8.5), 'return restores the prior episode position');
  await page.keyboard.press('Alt+ArrowLeft');
  await heading('“本地样本”的搜索结果').waitFor();
  checked('跨作品回到原作品和分集，再回原搜索结果');

  await page.locator('.work-grid .work-card').filter({hasText: works[0].title}).click();
  await button('播放第2集').click();
  await playing(works[0].episodes[1].id);
  await button('暂停').click();
  await video().evaluate(element => { element.currentTime = 12; });
  await playhead(12);
  await page.waitForFunction(() => document.querySelector('.seek-range')?.value === '12');
  await button('后退 5 秒').click();
  await playhead(7);
  await button('前进 5 秒').click();
  await playhead(12);
  await page.locator('.player').press('Shift+ArrowLeft');
  await playing(works[0].episodes[0].id);
  await page.locator('.player').press('Shift+ArrowRight');
  await playing(works[0].episodes[1].id);
  checked('同集后跳、前跳以及上下集快捷键各自独立');

  await button('切换全屏').click();
  await page.waitForFunction(() => !!document.fullscreenElement);
  await page.evaluate(() => { window.qaFullscreen = document.fullscreenElement; });
  await page.getByRole('combobox', {name: '全屏选集'}).selectOption(works[0].episodes[2].id);
  await playing(works[0].episodes[2].id);
  assert.equal(await page.evaluate(() => document.fullscreenElement === window.qaFullscreen), true);
  await button('切换全屏').click();
  await page.waitForFunction(() => !document.fullscreenElement);
  checked('全屏直接选集并保持同一个全屏容器');

  await button('播放第2集').click();
  await playing(works[0].episodes[1].id);
  await button('加入播单').click();
  await related(works[1].title).click();
  await heading(works[1].title).waitFor();
  await playing(works[1].episodes[0].id);
  await button('加入播单').click();
  await button('播单').click();
  const queue = page.getByRole('region', {name: '播放播单'});
  const entries = queue.getByRole('listitem');
  assert.equal(await entries.count(), 2);
  await entries.nth(1).getByRole('button', {name: '上移', exact: true}).click();
  assert.match(await entries.first().innerText(), /山海回信/);
  await entries.first().getByRole('button', {name: '下移', exact: true}).click();
  await entries.first().getByRole('button', {name: '播放', exact: true}).click();
  await playing(works[0].episodes[1].id);
  await button('下一条').click();
  await playing(works[1].episodes[0].id);
  await button('上一条').click();
  await playing(works[0].episodes[1].id);
  checked('播单按指定分集跨作品播放并支持调整顺序');

  await page.getByText('播放设置', {exact: true}).click();
  const audio = page.getByRole('combobox', {name: '音频输出', exact: true});
  await audio.waitFor();
  assert.equal(await page.locator('.playback-options-panel').evaluate(panel => panel.scrollWidth <= panel.clientWidth + 1), true);
  const routableOutputs = await page.evaluate(async () => (await navigator.mediaDevices.enumerateDevices())
    .filter(device => device.kind === 'audiooutput' && device.deviceId && device.deviceId !== 'default').map(device => device.deviceId));
  if (routableOutputs.length) {
    await audio.getByRole('option').nth(1).waitFor({state: 'attached'});
    const selected = routableOutputs[0];
    await audio.selectOption(selected);
    await page.waitForFunction(id => document.querySelector('video')?.sinkId === id, selected);
    await audio.selectOption('');
    await page.waitForFunction(() => document.querySelector('video')?.sinkId === '');
    checked('可在实际 Electron 播放中切换音频设备并恢复系统默认');
  } else checked('测试环境仅暴露系统默认输出');
  await page.evaluate(() => { window.qaVideo = document.querySelector('.player video'); });
  assert.equal(await page.evaluate(() => window.open('about:blank', 'unrelated') === null), true);
  [popup] = await Promise.all([app.waitForEvent('window', {timeout: 6000}), button('独立播放窗口').click()]);
  await popup.getByRole('button', {name: '收回播放器'}).waitFor();
  await page.waitForFunction(() => window.qaVideo.isConnected && window.qaVideo.ownerDocument !== document && !window.qaVideo.paused);
  const popupStyle = await popup.locator('.player').evaluate(element => ({
    width: element.getBoundingClientRect().width,
    viewport: innerWidth,
    flex: getComputedStyle(element).display,
  }));
  assert.ok(popupStyle.width <= popupStyle.viewport && popupStyle.flex === 'flex', 'popup has its responsive player stylesheet');
  const popupControls = popup.locator('.control-row');
  await popupControls.getByRole('button', {name: '暂停', exact: true}).click();
  await popup.waitForFunction(() => document.querySelector('video')?.paused);
  await popupControls.getByRole('button', {name: '播放', exact: true}).click();
  await popup.waitForFunction(() => !document.querySelector('video')?.paused);
  await page.getByRole('textbox', {name: '搜索漫剧名称'}).fill('独立窗口');
  await button('搜索').click();
  await heading('“独立窗口”的搜索结果').waitFor();
  assert.equal(await page.evaluate(() => window.qaVideo.isConnected && window.qaVideo.ownerDocument !== document), true);
  await popup.locator('video').evaluate(element => { element.currentTime = element.duration - 0.2; });
  await popup.waitForFunction(id => {
    const video = document.querySelector('video');
    return video?.src.endsWith('/' + id) && !video.paused && video.currentTime > 0.1;
  }, works[1].episodes[0].id, {timeout: 6000});
  await heading('“独立窗口”的搜索结果').waitFor();
  await popup.evaluate(() => window.close()).catch(() => {});
  await heading(works[1].title).waitFor();
  await playing(works[1].episodes[0].id);
  checked('同一播放器移入独立窗口，主窗搜索时跨作品连播，收回后保持播放');

  await app.close();
  await launch();
  await button('播单').click();
  await page.getByRole('region', {name: '播放播单'}).getByRole('listitem').first().waitFor();
  assert.equal(await page.getByRole('region', {name: '播放播单'}).getByRole('listitem').count(), 2);
  checked('播单跨进程重启保留');
  await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].setContentSize(1024, 720));
  await page.getByRole('region', {name: '播放播单'}).getByRole('button', {name: '播放', exact: true}).first().click();
  await playing(works[0].episodes[1].id);
  const overflow = await page.evaluate(() => ['.topbar', '.control-row', '.playback-options'].filter(selector => {
    const element = document.querySelector(selector);
    return element.scrollWidth > element.clientWidth + 1;
  }));
  assert.deepEqual(overflow, [], 'desktop navigation and playback controls fit at minimum window width');
  const firstScreen = await page.evaluate(() => {
    const content = document.querySelector('.content-scroll');
    content.scrollTo({top: 0, behavior: 'instant'});
    const controls = document.querySelector('.control-row').getBoundingClientRect();
    const cache = document.querySelector('.series-buffer');
    return controls.bottom <= innerHeight && controls.bottom < cache.getBoundingClientRect().top && !cache.open;
  });
  assert.equal(firstScreen, true, 'playback controls are above the fold and full-series cache starts collapsed');
  checked('1024 像素宽的窗口首屏可操作播放器，整剧缓存默认折叠');
  assert.deepEqual(errors, []);
  const report = {passed: true, checks, output};
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  console.error(error);
  throw error;
} finally {
  if (popup && !popup.isClosed()) await popup.evaluate(() => window.close()).catch(() => {});
  await app?.close();
}
