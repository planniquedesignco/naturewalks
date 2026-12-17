/* NatureWalks V50: prepare experience videos locally before uploading to R2. */
(function(g){
 'use strict';
 const MB=1024*1024,MAX_UPLOAD=20*MB,MAX_SOURCE=250*MB,MAX_DURATION=180,TARGET_BYTES=15*MB;
 const videoTypes=new Set(['video/mp4','video/webm','video/quicktime','video/x-m4v']);
 const formats=['video/mp4;codecs=avc1.42001f,mp4a.40.2','video/mp4;codecs=avc1,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm'];
 function isVideo(file){return !!file&&(videoTypes.has(file.type)||/\.(mp4|webm|mov|m4v)$/i.test(file.name||''))}
 function settings(width,height,duration,size){
  const audio=96000,budget=Math.floor(TARGET_BYTES*8*.85/duration);
  const estimated=Math.floor(size*8/duration*.82)-audio;
  const bitrate=Math.max(260000,Math.min(1800000,budget-audio,Math.max(260000,estimated)));
  const shortCap=bitrate<500000?360:bitrate<850000?540:720,longCap=Math.round(shortCap*16/9);
  const landscape=width>=height,scale=Math.min(1,(landscape?longCap:shortCap)/width,(landscape?shortCap:longCap)/height);
  const even=n=>Math.max(2,Math.floor(n/2)*2);
  return {width:even(width*scale),height:even(height*scale),fps:24,videoBitsPerSecond:bitrate,audioBitsPerSecond:audio};
 }
 function startAudio(){
  try{
   const Audio=g.AudioContext||g.webkitAudioContext;if(!Audio)return null;
   const context=new Audio(),ready=Promise.resolve(context.resume()).then(()=>context.state==='running',()=>false);
   return {context,ready};
  }catch{return null}
 }
 function closeAudio(audio){if(audio?.context)try{audio.context.close().catch(()=>{})}catch{}}
 function deadline(promise,ms,message){
  let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms)})]).finally(()=>clearTimeout(timer));
 }
 function waitMedia(video,event,ready){
  if(ready())return Promise.resolve();
  return new Promise((resolve,reject)=>{
   const finish=error=>{clearTimeout(timer);video.removeEventListener(event,check);video.removeEventListener('error',bad);error?reject(error):resolve()};
   const check=()=>{if(ready())finish()};
   const bad=()=>finish(Error('This video could not be opened. Try an MP4 (H.264) file.'));
   const timer=setTimeout(()=>finish(Error('Video could not be opened. Try an MP4 (H.264) file.')),15000);
   video.addEventListener(event,check);video.addEventListener('error',bad);
   if(video.error)bad();else check();
  });
 }
 function createRecorder(stream,config){
  if(typeof g.MediaRecorder==='undefined')throw Error('Video preparation is not supported here. Open the admin in a current Chrome or Edge browser.');
  for(const mimeType of formats){
   try{
    if(typeof g.MediaRecorder.isTypeSupported==='function'&&!g.MediaRecorder.isTypeSupported(mimeType))continue;
    return new g.MediaRecorder(stream,{mimeType,videoBitsPerSecond:config.videoBitsPerSecond,audioBitsPerSecond:config.audioBitsPerSecond});
   }catch{}
  }
  throw Error('No supported video encoder was found. Try a current Chrome or Edge browser.');
 }
 async function prepareVideo(file,onProgress=()=>{},audio=null){
  if(!isVideo(file))throw Error('Choose an MP4, WebM or MOV video.');
  if(!file.size||file.size>MAX_SOURCE)throw Error('Choose a video smaller than 250 MB.');
  const video=document.createElement('video'),url=URL.createObjectURL(file);
  let source,destination,captured,canvasStream,stream,recorder,drawTimer,guardTimer,recordHandlers=null;
  try{
   video.preload='auto';video.playsInline=true;video.setAttribute('playsinline','');video.setAttribute('aria-hidden','true');
   // Attach offscreen for browsers that do not render detached video elements.
   video.style.cssText='position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:0;pointer-events:none;';
   document.body.appendChild(video);video.src=url;
   await waitMedia(video,'loadedmetadata',()=>video.readyState>=1);
   const duration=video.duration;
   if(!Number.isFinite(duration)||duration<=0||!video.videoWidth||!video.videoHeight)throw Error('This video has no readable duration or picture.');
   if(duration>MAX_DURATION)throw Error('Choose a video up to 3 minutes long.');
   await waitMedia(video,'loadeddata',()=>video.readyState>=2);
   // Skip re-encoding clips that already satisfy the web size and bitrate goals.
   // Keeps small clips sharp, fast to upload, and compatible on more devices.
   if(['video/mp4','video/webm'].includes(file.type)&&file.size<=TARGET_BYTES&&Math.max(video.videoWidth,video.videoHeight)<=1280&&Math.min(video.videoWidth,video.videoHeight)<=720&&file.size*8/duration<=1200000){onProgress(100);return file;}
   if(document.hidden)throw Error('Keep the admin page open while preparing the video, then try again.');
   const cfg=settings(video.videoWidth,video.videoHeight,duration,file.size);
   const canvas=document.createElement('canvas');canvas.width=cfg.width;canvas.height=cfg.height;
   const ctx=canvas.getContext('2d',{alpha:false});
   if(!ctx||!canvas.captureStream)throw Error('Video preparation is not supported here. Open the admin in a current Chrome or Edge browser.');
   const draw=()=>ctx.drawImage(video,0,0,canvas.width,canvas.height);draw();
   canvasStream=canvas.captureStream(cfg.fps);
   // Prefer the browser's original audio track. Capture ignores element muting.
   // Where captureStream is unavailable, route the audio through Web Audio.
   const capture=video.captureStream||video.mozCaptureStream;
   if(capture){
    try{captured=capture.call(video)}catch{}
   }
   let audioTracks=captured?.getAudioTracks()||[];
   if(!captured?.getVideoTracks().length&&!audioTracks.length){
    if(!audio?.context||!await deadline(audio.ready,3000,'Audio preparation is blocked. Try a current Chrome or Edge browser.'))throw Error('Audio preparation is not supported here. Try a current Chrome or Edge browser.');
    source=audio.context.createMediaElementSource(video);
    destination=audio.context.createMediaStreamDestination();
    source.connect(destination);
    audioTracks=destination.stream.getAudioTracks();
   }
   video.muted=!source; // audio graph is not connected to speakers.
   stream=new MediaStream([...canvasStream.getVideoTracks(),...audioTracks]);
   recorder=createRecorder(stream,cfg);
   const chunks=[];let size=0,failure=null,finished=false,lastProgress=0;
   const recorded=new Promise((resolve,reject)=>{
    const stop=error=>{
     if(finished)return;finished=true;failure=error||null;
     clearInterval(drawTimer);clearTimeout(guardTimer);video.pause();
     if(recorder.state!=='inactive')try{recorder.stop()}catch(e){reject(error||e)}
     else reject(error||Error('Video recording did not start.'));
    };
    const ended=()=>{try{draw()}catch{}stop()};
    const broken=()=>stop(Error('Video preparation was interrupted. Try the upload again.'));
    const hidden=()=>{if(document.hidden)stop(Error('Keep the admin page open while preparing the video, then try again.'))};
    recordHandlers={ended,broken,hidden,stop};
    video.addEventListener('ended',ended);video.addEventListener('error',broken);document.addEventListener('visibilitychange',hidden);
    recorder.ondataavailable=e=>{if(e.data?.size){chunks.push(e.data);size+=e.data.size;if(size>MAX_UPLOAD)stop(Error('The video is still too large. Try a shorter clip.'))}};
    recorder.onerror=()=>stop(Error('The browser could not prepare this video. Try an MP4 clip or another browser.'));
    recorder.onstop=()=>{
     if(failure)return reject(failure);
     const type=(recorder.mimeType||chunks[0]?.type||'').split(';')[0];
     if(!chunks.length||!['video/mp4','video/webm'].includes(type)||size>MAX_UPLOAD)return reject(Error('The resulting video is invalid or too large. Try a shorter MP4 clip.'));
     resolve(new Blob(chunks,{type}));
    };
    try{recorder.start(1000)}catch(e){finished=true;reject(Error('Unable to start the video encoder. Try another browser.'));return}
    drawTimer=setInterval(()=>{
     if(video.readyState>=2)try{draw()}catch{broken();return}
     const progress=Math.min(99,Math.floor(video.currentTime/duration*100));
     if(progress>=lastProgress+5){lastProgress=progress;onProgress(progress)}
    },1000/cfg.fps);
    guardTimer=setTimeout(()=>stop(Error('Video preparation took too long. Try a shorter clip.')),Math.max(30000,(duration*1.5+30)*1000));
    video.play().catch(()=>stop(Error('Video playback was blocked. Open the admin in Chrome or Edge and retry.')));
   });
   let blob=await deadline(recorded,Math.max(40000,(duration*1.5+40)*1000),'Video preparation timed out. Try a shorter clip.');
   // Retain an already-efficient MP4/WebM instead of enlarging it.
   if(['video/mp4','video/webm'].includes(file.type)&&file.size<=TARGET_BYTES&&file.size<=blob.size)blob=file;
   if(!blob.size||blob.size>MAX_UPLOAD)throw Error('The video is still too large. Try a shorter clip.');
   onProgress(100);return blob;
  }finally{
   clearInterval(drawTimer);clearTimeout(guardTimer);
   if(recordHandlers){video.removeEventListener('ended',recordHandlers.ended);video.removeEventListener('error',recordHandlers.broken);document.removeEventListener('visibilitychange',recordHandlers.hidden)}
   if(recorder&&recorder.state!=='inactive')try{recorder.stop()}catch{}
   video.pause();try{source?.disconnect()}catch{}
   for(const item of [captured,canvasStream,destination?.stream])for(const track of item?.getTracks()||[])try{track.stop()}catch{}
   video.removeAttribute('src');try{video.load()}catch{}video.remove();URL.revokeObjectURL(url);
  }
 }
 g.NWMediaOptimizer={isVideo,settings,startAudio,closeAudio,prepareVideo};
})(globalThis);
