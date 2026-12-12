const STORAGE_KEY = 'hongguo.playbackQueue';

export interface QueuedEpisode {
  seriesId: string;
  episodeId: string;
  title: string;
  order: number;
}

export function readPlaybackQueue(): QueuedEpisode[] {
  try {
    const entries: QueuedEpisode[] = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (!Array.isArray(entries)) return [];
    const seen = new Set<string>();
    return entries.filter(item => {
      if (!item || typeof item.seriesId !== 'string' || typeof item.episodeId !== 'string' ||
        typeof item.title !== 'string' || !Number.isSafeInteger(item.order) || item.order < 1 ||
        !item.seriesId || !item.episodeId || seen.has(item.episodeId)) return false;
      seen.add(item.episodeId);
      return true;
    });
  } catch {
    return [];
  }
}

export function savePlaybackQueue(entries: QueuedEpisode[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    return true;
  } catch {
    return false;
  }
}

export function PlaybackQueue({entries, onChange, onPlay}: {
  entries: QueuedEpisode[];
  onChange: (entries: QueuedEpisode[]) => void;
  onPlay: (item: QueuedEpisode) => void;
}) {
  function reorder(index: number, to: number) {
    const next = [...entries];
    [next[index], next[to]] = [next[to], next[index]];
    onChange(next);
  }

  return <section className="catalog-page" aria-label="播放播单">
    <div className="page-heading"><h1>播单</h1></div>
    {entries.length ? <ol className="playback-queue">
      {entries.map((item, index) => <li key={item.episodeId}>
        <div><strong>{item.title}</strong><span>第{item.order}集</span></div>
        <button className="primary-button" onClick={() => onPlay(item)}>播放</button>
        <button className="secondary-button" disabled={index === 0} onClick={() => reorder(index, index - 1)}>上移</button>
        <button className="secondary-button" disabled={index === entries.length - 1} onClick={() => reorder(index, index + 1)}>下移</button>
        <button className="secondary-button" onClick={() => onChange(entries.filter(entry => entry.episodeId !== item.episodeId))}>移除</button>
      </li>)}
    </ol> : <p>在播放页将正在观看的分集加入播单。</p>}
  </section>;
}
