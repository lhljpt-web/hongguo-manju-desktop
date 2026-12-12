import type {Client,Page,SeriesSummary} from 'openhongguo';
import type {Catalog,Work} from '../shared/types';
import {AppError} from './errors';
import {safeJson} from './json';
import {validId} from './library';

// SDK 0.4.1 omits many cover URLs from its summaries. Use only the corresponding
// public search response, never a second round of per-series detail requests.
export function collectCovers(body:Uint8Array,covers:Map<string,string>){
 if(body[0]!==123)return;
 let data;
 try{data=safeJson(Buffer.from(body).toString('utf8'))}catch{return}
 if(!Array.isArray(data?.search_tabs))return;
 for(const tab of data.search_tabs){
  if(!Array.isArray(tab?.data))continue;
  for(const row of tab.data){
   if(!Array.isArray(row?.video_data))continue;
   for(const entry of row.video_data){
    const detail=entry?.video_detail;
    if(typeof detail?.series_cover==='string'&&detail.series_cover.startsWith('https://')){
     covers.set(detail.series_id,detail.series_cover);
    }
   }
  }
 }
}

export function directoryPage(query:string,offset:number,page:Page<SeriesSummary>,covers:Map<string,string>):Catalog{
 const items=new Map<string,Work>();
 for(const entry of page.items??[]){
  if(!validId(entry.id)||!entry.title?.trim())throw new AppError('INVALID_SEARCH_DATA','剧集目录返回的作品信息不完整。');
  items.set(entry.id,{id:entry.id,title:entry.title,description:entry.description||'',total:entry.episode_count||0,
   cover:entry.cover_url||covers.get(entry.id)||''});
 }
 const nextOffset=page.has_more?Number(page.cursor):offset;
 if(page.has_more&&(!Number.isSafeInteger(nextOffset)||nextOffset<=offset)){
  throw new AppError('INVALID_PAGINATION','剧集目录未返回有效的下一页，请刷新或切换到官网搜索。');
 }
 return {items:[...items.values()],hasMore:page.has_more,nextOffset,label:'搜索：'+query,source:'剧集目录'};
}

export function createDirectorySearch(profile:string){
 const covers=new Map<string,string>();
 let client:Promise<Client>|undefined;
 async function connect(){
  const {createClient,nodeTransport}=await import('openhongguo');
  const send=nodeTransport({timeoutMs:12000});
  return createClient({profile,deviceResets:0,retryAttempts:1,transport:async request=>{
   const response=await send(request);
   if(response.status===200&&new URL(request.url).pathname.includes('/search/')){
    covers.clear();
    collectCovers(response.body,covers);
   }
   return response;
  }});
 }
 return async(query:string,offset:number)=>{
  let page:Page<SeriesSummary>;
  try{
   const directory=await (client??=connect());
   // The series tab can repeat the leading results even with an advancing cursor.
   // Widen subsequent batches, bounded to keep response parsing and memory small.
   page=await directory.search(query,{tab:'剧集',pageSize:Math.min(120,offset+40),cursor:offset?String(offset):undefined});
  }catch{
   throw new AppError('DIRECTORY_UNAVAILABLE','剧集目录暂时不可用，可切换到官网搜索或稍后重试。');
  }
  return directoryPage(query,offset,page,covers);
 };
}
