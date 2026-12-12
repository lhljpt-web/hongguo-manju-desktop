import {execFile} from 'node:child_process';

export async function coverResponse(request:Request,ffmpeg:string):Promise<Response>{
 const url=new URL(request.url.replace(/^manju-cover:/,'https:'));
 if(!/^https:\/\/p\d+-(?:reading|novel)-sign\.(?:fqnovelpic|byteimg)\.com\/.*\.heic$/i.test(url.origin+url.pathname)||url.username||url.password){
  return new Response(null,{status:400});
 }
 try{
  const signal=AbortSignal.any([request.signal,AbortSignal.timeout(12000)]);
  const response=await fetch(url,{signal,redirect:'error'});
  if(!response.ok)return new Response(null,{status:502});
  const bytes=new Uint8Array(await response.arrayBuffer());
  // HEIC stores tiles before the index. A plain pipe cannot seek back to them.
  const jpeg=await new Promise<Buffer>((resolve,reject)=>{
   const child=execFile(ffmpeg,['-v','error','-protocol_whitelist','cache,pipe','-f','mov','-i','cache:pipe:0',
    '-frames:v','1','-vf','scale=360:-2,format=yuvj420p','-f','image2pipe','-c:v','mjpeg','pipe:1'],
    {encoding:'buffer',windowsHide:true,signal},(error,output)=>error||!output.length?reject(error):resolve(output));
   child.stdin!.on('error',reject).end(bytes);
  });
  return new Response(new Uint8Array(jpeg),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, max-age=120'}});
 }catch{return new Response(null,{status:502})}
}
