import type {BufferState,Episode} from '../shared/types';

export function cacheProgressText(state:BufferState|null,episodes:Episode[],error=''){
 if(error)return error;
 if(!state)return '正在读取缓存状态…';
 if(state.status==='complete')return '全剧已缓存';
 if(state.status==='paused'||state.status==='partial')return state.message;
 if(!state.activeId){
  if(state.cachedCurrentId)return state.nextId&&state.cachedIds?.includes(state.nextId)?'本集和下一集已就绪':'本集已就绪';
  return '等待当前集就绪';
 }
 const order=episodes.find(item=>item.id===state.activeId)?.order;
 const label=order?`第 ${order} 集`:'当前任务';
 const activity=state.active;
 if(activity?.stage==='downloading')return `${label} · 下载 ${activity.percent??0}%（${((activity.transferred??0)/1048576).toFixed(1)} / ${((activity.total??0)/1048576).toFixed(1)} MiB）`;
 if(activity?.stage==='processing')return `${label} · 处理 ${activity.percent??0}%`;
 if(activity?.stage==='waiting')return `${label} · 等待视频处理`;
 if(activity?.stage==='finalizing')return `${label} · 正在保存`;
 return `${label} · 正在获取资源`;
}

export function CacheProgress({state, episodes, error, onRetry, onCacheAll}: {
 state: BufferState | null;
 episodes: Episode[];
 error: string;
 onRetry: () => void;
 onCacheAll: () => void;
}) {
 const percent = state?.total ? Math.floor(state.ready / state.total * 100) : 0;
 const needsRetry = !!error || state?.status === 'paused' || !!state?.failed;
 return <details className="series-buffer">
  <summary className="cache-heading">
   <strong>整剧缓存</strong>
   <span>{state ? `已缓存 ${state.ready}/${state.total} 集` : error ? '读取失败' : '正在读取缓存状态…'}</span>
   {needsRetry && state && <span>{state.status === 'paused' ? '已暂停' : '需处理'}</span>}
   <span className="buffer-summary">{cacheProgressText(state,episodes,error)}</span>
   <b>{state ? `${percent}%` : '—'}</b>
  </summary>
  <div className="cache-body">
   <progress className="cache-progress" value={state?.ready ?? 0} max={state?.total || 1} aria-label="整剧已缓存集数" />
   <div className="cache-detail"><span>{state?.nextId?'连播时预取下一集':'仅按需准备当前集'} · 整季缓存需手动添加</span>{!!state?.bytesPerSecond && <span>总下载速度 {(state.bytesPerSecond/1048576).toFixed(1)} MiB/s</span>}{!!state?.failed && state.status !== 'partial' && <span>{state.failed} 集准备失败</span>}</div>
   <div className="cache-actions">
    <button className="secondary-button" onClick={onCacheAll}>缓存当前整季</button>
    {needsRetry && <button className="secondary-button" onClick={onRetry}>重试缓存</button>}
   </div>
  </div>
 </details>;
}
