import {encodingRateArgs} from './encoding-budget';
import {open,stat} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {AppError} from './errors';

export function matchesEncodedDuration(actual: number, expected: number): boolean {
 // Source metadata and FFmpeg's final media timestamp can differ slightly.
 const tolerance = Math.max(1, Math.min(2, expected * 0.02));
 return actual > 0 && Math.abs(actual - expected) < tolerance;
}

// undefined means more prefix bytes are needed; only a front, complete moov is accepted.
export function streamableMp4(bytes:Buffer):boolean|undefined{
 let offset=0;
 while(offset+8<=bytes.length){
  let size=bytes.readUInt32BE(offset);const kind=bytes.toString('ascii',offset+4,offset+8);
  if(size===1){if(offset+16>bytes.length)return;const large=bytes.readBigUInt64BE(offset+8);if(large>BigInt(Number.MAX_SAFE_INTEGER))return false;size=Number(large)}
  if(size<8||size>2*1024*1024)return false;
  if(kind==='mdat')return false;
  if(offset+size>bytes.length)return;
  if(kind==='moov')return true;
  offset+=size;
 }
}
const delay=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
export class GrowingMedia{
 private done=false;private error=false;
 constructor(public file:string){}
 complete(file:string){this.file=file;this.done=true}
 fail(){this.error=true;this.done=true}
 response():Response{
  let offset=0,cancelled=false;
  const body=new ReadableStream<Uint8Array>({
   pull:async controller=>{
    while(!cancelled){
     if(this.error){controller.error(new Error('视频流准备中断，请重试'));return}
     const file=this.file;
     let handle;
     try{
      handle=await open(file,'r');
      const bytes=Buffer.allocUnsafe(128*1024);
      const {bytesRead}=await handle.read(bytes,0,bytes.length,offset);
      if(bytesRead){
       offset+=bytesRead;
       controller.enqueue(bytes.subarray(0,bytesRead));
       return;
      }
     }catch(error:any){
      if(error.code!=='ENOENT'){controller.error(new Error('本地视频流读取失败'));return}
     }finally{await handle?.close()}
     // A cache rename can complete while the reader is waiting on the old path.
     if(file!==this.file||this.error)continue;
     if(this.done){controller.close();return}await delay(50);
    }
   },cancel:()=>{cancelled=true},
  });
  return new Response(body,{headers:{'content-type':'video/mp4','accept-ranges':'none','cache-control':'no-store'}});
 }
}

// The partial file doubles as the queue. A slow encoder never holds up the
// network reader, and the backlog occupies at most one extra block in RAM.
export class ProgressiveInput {
 private available=0;
 private ended=false;
 private wake?:()=>void;
 private readonly drained:Promise<void>;

 constructor(file:string,encoder:ProgressiveEncoder,signal:AbortSignal){
  this.drained=this.copy(file,encoder,signal);
  void this.drained.catch(()=>{});
 }
 advance(bytes:number){
  this.available=bytes;
  this.wake?.();
 }
 finish(){
  this.ended=true;
  this.wake?.();
  return this.drained;
 }
 private async copy(file:string,encoder:ProgressiveEncoder,signal:AbortSignal){
  const handle=await open(file,'r');
  const block=Buffer.allocUnsafe(256*1024);
  let offset=0;
  try{
   while(!signal.aborted){
    if(offset===this.available){
     if(this.ended)return;
     await new Promise<void>(resolve=>{this.wake=resolve});
     this.wake=undefined;
     continue;
    }
    const {bytesRead}=await handle.read(block,0,Math.min(block.length,this.available-offset),offset);
    if(!bytesRead)throw new AppError('MEDIA_CACHE','视频临时文件读取中断');
    await encoder.write(block.subarray(0,bytesRead));
    offset+=bytesRead;
   }
  }finally{await handle.close()}
 }
}

/** One non-seekable front-indexed input -> fragmented H.264/AAC MP4. */
export class ProgressiveEncoder{
 readonly ready:Promise<void>;readonly finished:Promise<void>;
 private child:ReturnType<typeof spawn>;private stopped=false;private readyDone=false;
 private readyResolve!:()=>void;private readyReject!:(error:unknown)=>void;
 constructor(ffmpeg:string,private output:string,key:Buffer|null,duration:number,codec:string,signal:AbortSignal,report:(percent:number)=>void){
  this.ready=new Promise((resolve,reject)=>{this.readyResolve=resolve;this.readyReject=reject});void this.ready.catch(()=>{});
  const args=['-hide_banner','-loglevel','error','-nostats','-progress','pipe:1',
   ...(key?['-decryption_key',key.toString('hex')]:[]),
   '-probesize','262144','-analyzeduration','500000','-i','pipe:0',
   ...(['h264','avc1'].includes(codec)?['-c:v','copy']:['-vf','scale=trunc(iw/2)*2:trunc(ih/2)*2',
    '-c:v','libx264','-preset','veryfast','-threads','4','-rc-lookahead','4','-crf','20',...encodingRateArgs(duration,150*1024*1024)]),
   '-c:a','aac','-movflags','+empty_moov+default_base_moof','-frag_duration','250000','-flush_packets','1','-y',output];
  this.child=spawn(ffmpeg,args,{windowsHide:true,stdio:['pipe','pipe','pipe']});let progress='',actual=0,polling=false;
  const child=this.child,abort=()=>child.kill();signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();
  const inspect=async()=>{if(polling||this.stopped)return;polling=true;try{const info=await stat(output);if(info.size>150*1024*1024){child.kill();return}if(!this.readyDone&&info.size>1024){const h=await open(output,'r');try{const buffer=Buffer.alloc(Math.min(info.size,256*1024));await h.read(buffer,0,buffer.length,0);if(buffer.includes(Buffer.from('moof'))&&buffer.includes(Buffer.from('mdat'))){this.readyDone=true;this.readyResolve()}}finally{await h.close()}}}catch{}finally{polling=false}};
  const poll=setInterval(()=>void inspect(),100),timeout=setTimeout(()=>child.kill(),180000);
  this.finished=new Promise((resolve,reject)=>{
   const finish=(success:boolean)=>{if(this.stopped)return;this.stopped=true;clearInterval(poll);clearTimeout(timeout);signal.removeEventListener('abort',abort);const error=new AppError(signal.aborted?'CANCELLED':'MEDIA_DECODE',signal.aborted?'播放准备已取消':'渐进视频处理未完成，将使用完整准备');if(!this.readyDone)this.readyReject(error);success?resolve():reject(error)};
   child.stdout?.on('data',data=>{progress+=data;if(progress.length>50000)progress=progress.slice(-25000);const time=Number([...progress.matchAll(/^out_time_us=(\d+)\r?\n/gm)].at(-1)?.[1])/1e6;if(Number.isFinite(time)){actual=time;report(Math.min(99,Math.floor(time/duration*100)))}void inspect()});
   child.stderr?.resume();child.stdin?.on('error',()=>{});
   child.once('error',()=>finish(false));child.once('close',code=>finish(!signal.aborted&&code===0&&matchesEncodedDuration(actual,duration)));
  });void this.finished.catch(()=>{});
 }
 async write(bytes:Uint8Array){if(this.stopped||!this.child.stdin)throw new AppError('MEDIA_DECODE','渐进输入无法继续');await new Promise<void>((resolve,reject)=>{this.child.stdin!.write(bytes,error=>error?reject(new AppError('MEDIA_DECODE','渐进输入无法继续')):resolve())})}
 end(){this.child.stdin?.end();return this.finished}
 stop(){this.child.kill()}
}
