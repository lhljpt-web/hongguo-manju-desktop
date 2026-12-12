import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import type {MouseEvent, ReactNode, RefObject} from 'react';
import {createPortal} from 'react-dom';
import {PLAYBACK_WINDOW_NAME} from '../shared/types';
import type {UiTheme} from './ui-theme';

export function PlaybackWindow({children, playerHost, theme, title, onChange, notify}: {
  children: (windowControl: ReactNode) => ReactNode;
  playerHost: RefObject<HTMLDivElement | null>;
  theme: UiTheme;
  title: string;
  onChange: (detached: boolean) => void;
  notify: (message: string) => void;
}) {
  const [host] = useState(() => document.createElement('div'));
  const anchor = useRef<HTMLDivElement>(null);
  const detachedWindow = useRef<Window | null>(null);
  const [detached, setDetached] = useState(false);

  useLayoutEffect(() => {
    anchor.current?.append(host);
    playerHost.current = host;
    return () => {
      const separate = detachedWindow.current;
      detachedWindow.current = null;
      separate?.close();
      host.remove();
      playerHost.current = null;
    };
  }, [host, playerHost]);

  useEffect(() => {
    const doc = detachedWindow.current?.document;
    if (!doc) return;
    doc.documentElement.dataset.theme = theme;
    doc.title = title;
  }, [theme, title, detached]);

  function detach(event: MouseEvent<HTMLButtonElement>) {
    if (detachedWindow.current) return;
    try {
      const separate = window.open('about:blank', PLAYBACK_WINDOW_NAME, 'popup');
      if (!separate) {
        notify('暂时无法打开独立播放窗口，请重试。');
        return;
      }
      const settings = event.currentTarget.closest('details');
      if (settings) settings.open = false;
      detachedWindow.current = separate;
      separate.addEventListener('pagehide', () => {
        if (detachedWindow.current !== separate) return;
        detachedWindow.current = null;
        anchor.current?.append(host);
        setDetached(false);
        onChange(false);
      }, {once: true});
      for (const style of document.querySelectorAll('link[rel="stylesheet"], style')) {
        const copy = style.cloneNode(true);
        if (style instanceof HTMLLinkElement) (copy as HTMLLinkElement).href = style.href;
        separate.document.head.append(copy);
      }
      separate.document.documentElement.lang = document.documentElement.lang;
      separate.document.body.className = 'detached-player';
      // The portal always targets this node so the existing video and React state move together.
      separate.document.body.append(host);
      setDetached(true);
      onChange(true);
    } catch {
      detachedWindow.current?.close();
      notify('暂时无法打开独立播放窗口，请重试。');
    }
  }

  const restore = () => detachedWindow.current?.close();
  const control = !detached && <button className="control-button player-window-button" onClick={detach}>独立播放窗口</button>;

  return <>
    <div ref={anchor} className="player-window-anchor">
      {detached && <div className="player-window-placeholder">
        <p>正在独立窗口播放</p>
        <button className="secondary-button" onClick={restore}>收回到主窗口</button>
      </div>}
    </div>
    {createPortal(<>
      {detached && <div className="detached-player-header">
        <strong>{title}</strong>
        <button className="secondary-button" onClick={restore}>收回播放器</button>
      </div>}
      {children(control)}
    </>, host)}
  </>;
}
