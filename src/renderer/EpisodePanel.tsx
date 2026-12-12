import {memo,useCallback,useLayoutEffect,useRef,useState} from 'react';
import type {BufferState,Episode} from '../shared/types';

interface Props {
 episodes:Episode[];
 selected?:Episode;
 buffer:BufferState|null;
 onSelect:(episode:Episode)=>void;
}

export function EpisodePanel({episodes,selected,buffer,onSelect}:Props){
 const [descending,setDescending]=useState(false);
 const [target,setTarget]=useState('');
 const latest=useRef(onSelect);
 latest.current=onSelect;
 const select=useCallback((item:Episode)=>latest.current(item),[]);
 const grid=useRef<HTMLDivElement>(null);
 const cached=new Set(buffer?.cachedIds);
 const active=new Set(buffer?.activities?.map(item=>item.episodeId));
 const ordered=descending?[...episodes].reverse():episodes;
 useLayoutEffect(()=>{
  const list=grid.current;
  const button=list?.querySelector<HTMLElement>('.current');
  if(!list||!button)return;
  const top=button.offsetTop;
  if(top<list.scrollTop||top+button.offsetHeight>list.scrollTop+list.clientHeight){
   list.scrollTop=top-(list.clientHeight-button.offsetHeight)/2;
  }
 },[descending,selected?.id]);
 return <aside className="episode-panel">
  <div className="episode-heading"><div><h2>选集</h2><span>共 {episodes.length} 集</span></div>
   <button onClick={()=>setDescending(!descending)}>{descending?'倒序 ↓':'正序 ↑'}</button>
  </div>
  {episodes.length>20&&<form className="episode-jump" onSubmit={event=>{
   event.preventDefault();
   const item=episodes.find(item=>item.order===Number(target));
   if(item){onSelect(item);setTarget('')}
  }}>
   <input type="number" min={1} max={episodes.length} required aria-label="跳到第几集" placeholder="输入集数" value={target} onChange={event=>setTarget(event.target.value)}/>
   <button type="submit">跳转</button>
  </form>}
  <div className="episode-grid" ref={grid}>{ordered.map(item=>
   <EpisodeButton key={item.id} episode={item} current={item.id===selected?.id}
    status={cached.has(item.id)?'cached':active.has(item.id)?'preparing':''} onSelect={select}/>
  )}</div>
  <div className="episode-legend"><span className="cached">已缓存</span><span className="preparing">准备中</span></div>
 </aside>;
}

const EpisodeButton=memo(function EpisodeButton({episode,current,status,onSelect}:{
 episode:Episode;current:boolean;status:string;onSelect:Props['onSelect'];
}){
 return <button className={current?'current':status} aria-current={current?'true':undefined}
  title={status==='cached'?'已缓存':status?'正在准备':undefined}
  onClick={()=>onSelect(episode)} aria-label={`播放第${episode.order}集`}>{episode.order}</button>;
});
