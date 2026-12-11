
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MediaCache } from '../src/main/media';
import { ProgressiveEncoder } from '../src/main/progressive';

const ffmpeg = path.resolve('runtime-bundle/ffmpeg.exe');
const declaredDuration = 61.023;
const truncatedDuration = 61.023 + 11;
const episodeId = '7695386527160863769';

test('FFmpeg cache paths handle a small duration discrepancy without accepting truncation', { skip: !existsSync(ffmpeg) }, async t => {
 const directory = await mkdtemp(path.join(tmpdir(), 'manju-duration-'));
 t.after(() => rm(directory, { recursive: true, force: true }));
 const clip = path.join(directory, 'source.mp4');
 const generate = spawnSync(ffmpeg, [
  '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=64x64:rate=30',
  '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100', '-t', '60',
  '-c:v', 'libx264', '-threads', '2', '-c:a', 'aac', '-movflags', '+faststart', '-y', clip,
 ], { windowsHide: true, encoding: 'utf8', timeout: 30000 });
 assert.equal(generate.status, 0, generate.stderr);
 const source = await readFile(clip);

 for (const [label, duration] of [['small difference', declaredDuration], ['truncated clip', truncatedDuration]] as const) {
  await t.test('completed file: ' + label, async t => {
   const server = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Length': source.length });
    response.end(source);
   });
   await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
   t.after(() => server.close());
   const address = server.address();
   assert.ok(address && typeof address === 'object');
   const cache = new MediaCache(path.join(directory, label), ffmpeg, async id => ({
    episodeId: id, duration, codec: 'h264', definition: '720p', encrypted: false,
    url: 'http://127.0.0.1:' + address.port, size: source.length,
   }), { progressive: false, freeBytes: async () => 10 * 1024 ** 3 });
   t.after(() => cache.close());
   await cache.init();
   if (duration === truncatedDuration) {
    await assert.rejects(cache.prepare(episodeId), { code: 'MEDIA_DECODE' });
    assert.equal(cache.stateFor([episodeId]).ready, 0);
   } else {
    const playback = await cache.prepare(episodeId);
    assert.equal(playback.episodeId, episodeId);
    assert.equal(cache.stateFor([episodeId]).ready, 1);
   }
  });

  await t.test('streaming encoder: ' + label, async t => {
   const encoder = new ProgressiveEncoder(ffmpeg, path.join(directory, label + '.mp4'), null,
    duration, 'h264', AbortSignal.timeout(30000), () => {});
   t.after(async () => { encoder.stop(); await encoder.finished.catch(() => {}); });
   await encoder.write(source);
   if (duration === truncatedDuration) await assert.rejects(encoder.end(), { code: 'MEDIA_DECODE' });
   else await encoder.end();
  });
 }
});
