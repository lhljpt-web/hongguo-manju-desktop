import {useEffect, useRef, useState} from 'react';
import type {RefObject} from 'react';

type RoutableVideo = HTMLVideoElement & {sinkId: string; setSinkId(id: string): Promise<void>};

export function AudioOutputControl({video, source, value, onChange, notify}: {
  video: RefObject<HTMLVideoElement | null>;
  source?: string;
  value: string;
  onChange: (id: string) => void;
  notify: (message: string) => void;
}) {
  const [devices, setDevices] = useState<MediaDeviceInfo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const actions = useRef({onChange, notify});
  actions.current = {onChange, notify};
  const media = navigator.mediaDevices;
  const supported = !!media && 'setSinkId' in HTMLMediaElement.prototype;

  useEffect(() => {
    if (!supported || !source) return;
    let live = true;
    const list = async () => {
      const available = await media.enumerateDevices();
      if (live) setDevices(available.filter(device => device.kind === 'audiooutput' && device.deviceId && device.deviceId !== 'default'));
    };
    const refresh = () => void list().catch(() => {});
    refresh();
    media.addEventListener('devicechange', refresh);
    return () => { live = false; media.removeEventListener('devicechange', refresh); };
  }, [media, source, supported]);

  useEffect(() => {
    const element = video.current as RoutableVideo | null;
    if (!supported || !source || !value || !element) return;
    const available = !devices || devices.some(device => device.deviceId === value);
    if (available && element.sinkId === value) return;
    let live = true;
    const restore = async () => {
      if (available) {
        try { await element.setSinkId(value); return; } catch {}
      }
      if (!live) return;
      try {
        if (element.sinkId) await element.setSinkId('');
        if (live) {
          actions.current.onChange('');
          actions.current.notify('所选音频设备不可用，已切回系统默认输出。');
        }
      } catch {
        if (live) actions.current.notify('所选音频设备不可用，请选择其他输出设备。');
      }
    };
    void restore();
    return () => { live = false; };
  }, [devices, source, supported, value, video]);

  async function select(id: string) {
    const element = video.current as RoutableVideo | null;
    if (!element) return;
    setBusy(true);
    try {
      await element.setSinkId(id);
      if (video.current === element) actions.current.onChange(id);
    } catch {
      if (video.current === element) actions.current.notify('无法切换到所选音频设备。');
    } finally {
      setBusy(false);
    }
  }

  return <label className="audio-output-setting">音频输出
    <select value={value} aria-label="音频输出" disabled={!supported || !source || busy}
      onChange={event => void select(event.target.value)}>
      <option value="">系统默认</option>
      {value && !devices?.some(device => device.deviceId === value) && <option value={value}>已选设备</option>}
      {devices?.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || ('音频设备 ' + (index + 1))}</option>)}
    </select>
  </label>;
}
