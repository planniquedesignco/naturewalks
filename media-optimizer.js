/* NatureWalks V52: fast upload path and resumable browser video preparation. */
(function(g){
 'use strict';
 const MB=1024*1024,MAX_UPLOAD=20*MB,MAX_SOURCE=250*MB,MAX_DURATION=180,TARGET_BYTES=15*MB;
 const READY_BITRATE=2200000; // Includes the audio and container overhead.
 const videoTypes=new Set(['video/mp4','video/webm','video/quicktime','video/x-m4v']);
 const formats=['video/mp4;codecs=avc1.42001f,mp4a.40.2','video/mp4;codecs=avc1,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm'];
 function isVideo(file){return !!file&&(videoTypes.has(file.type)||/\.(mp4|webm|mov|m4v)$/i.test(file.name||''))}
 function isReady(file,width,height,duration){
  return ['video/mp4','video/webm'].includes(file.type)&&file.size>0&&file.size<=TARGET_BYTES&&Number.isFinite(duration)&&duration>0&&duration<=MAX_DURATION&&width>0&&height>0&&Math.max(width,height)<=1280&&Math.min(width,height)<=720&&file.size*8/duration<=READY_BITRATE;
 }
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
   let timer,finished=false;
   const finish=error=>{
    if(finished)return;finished=true;clearTimeout(timer);
    video.removeEventListener(event,check);video.removeEventListener('error',bad);document.removeEventListener('visibilitychange',visibility);
    error?reject(error):resolve()
   };
   const check=()=>{if(ready())finish()};
   const bad=()=>finish(Error('This video could not be opened. Try an MP4 (H.264) file.'));
   const visibility=()=>{
    clearTimeout(timer);
    if(video.error)return bad();
    if(ready())return finish();
    if(!document.hidden)timer=setTimeout(bad,15000)
   };
   video.addEventListener(event,check);video.addEventListener('error',bad);
   document.addEventListener('visibilitychange',visibility);visibility();
  });
 }
 function waitVisible(onProgress){
  if(!document.hidden)return Promise.resolve();
  onProgress(0,'paused');
  return new Promise(resolve=>{
   const check=()=>{if(document.hidden)return;document.removeEventListener('visibilitychange',check);onProgress(0,'active');resolve()};
   document.addEventListener('visibilitychange',check);check()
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
  let source,destination,captured,canvasStream,stream,recorder,drawTimer,guardTimer,finishTimer,recordHandlers=null;
  try{
   video.preload='metadata';video.playsInline=true;video.setAttribute('playsinline','');video.setAttribute('aria-hidden','true');
   // Attach offscreen for browsers that do not render detached video elements.
   video.style.cssText='position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:0;pointer-events:none;';
   document.body.appendChild(video);video.src=url;
   await waitMedia(video,'loadedmetadata',()=>video.readyState>=1);
   const duration=video.duration;
   if(!Number.isFinite(duration)||duration<=0||!video.videoWidth||!video.videoHeight)throw Error('This video has no readable duration or picture.');
   if(duration>MAX_DURATION)throw Error('Choose a video up to 3 minutes long.');
   // Read only the metadata first. A suitable MP4/WebM is uploaded as-is,
   // with no video decoding, playback, or second round of encoding.
   if(isReady(file,video.videoWidth,video.videoHeight,duration)){onProgress(100);return file;}
   await waitVisible(onProgress);
   video.preload='auto';
   // Some browsers keep the element at HAVE_METADATA after a metadata-only load.
   // Calling load() with preload=auto ensures the first frame is requested.
   if(video.readyState<2)video.load();
   await waitMedia(video,'loadeddata',()=>video.readyState>=2);
   await waitVisible(onProgress);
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
    let remaining=Math.max(30000,(duration*1.5+30)*1000),activeSince=null,playToken=0,paused=false;
    const progressValue=()=>Math.min(99,Math.max(0,Math.floor(video.currentTime/duration*100)));
    const clearActive=()=>{
     clearInterval(drawTimer);clearTimeout(guardTimer);
     if(activeSince!==null){remaining-=Math.max(0,Date.now()-activeSince);activeSince=null;}
    };
    const stop=error=>{
     if(finished)return;finished=true;failure=error||null;
     clearActive();playToken++;video.pause();
     if(recorder.state!=='inactive'){
      finishTimer=setTimeout(()=>reject(error||Error('Video preparation could not finish. Try again.')),15000);
      try{recorder.stop()}catch(e){clearTimeout(finishTimer);reject(error||e)}
     }else reject(error||Error('Video recording did not start.'));
    };
    const ended=()=>{try{draw()}catch{}stop()};
    const broken=()=>stop(Error('Video preparation was interrupted. Try the upload again.'));
    const startActive=()=>{
     if(finished||activeSince!==null)return;
     if(remaining<=0)return stop(Error('Video preparation took too long. Try a shorter clip.'));
     activeSince=Date.now();const token=++playToken;
     if(video.ended)return ended();
     // Resume the time budget only while the tab is visible.
     drawTimer=setInterval(()=>{
      if(finished||paused||document.hidden)return;
      if(video.readyState>=2)try{draw()}catch{broken();return}
      const progress=progressValue();
      if(progress>=lastProgress+5){lastProgress=progress;onProgress(progress,'active')}
     },1000/cfg.fps);
     guardTimer=setTimeout(()=>stop(Error('Video preparation took too long. Try a shorter clip.')),remaining);
     try{
      if(video.readyState>=2)draw();
      // Safari/mobile may suspend a Web Audio context in the background.
      if(source&&audio?.context?.state==='suspended')audio.context.resume().catch(()=>{});
      Promise.resolve(video.play()).catch(()=>{
       if(!finished&&!paused&&!document.hidden&&token===playToken)stop(Error('Video playback was blocked. Open the admin in Chrome or Edge and retry.'));
      });
     }catch{broken()}
    };
    const visibility=()=>{
     if(finished)return;
     if(document.hidden){
      if(paused)return;
      paused=true;playToken++;clearActive();video.pause();
      try{if(recorder.state==='recording')recorder.pause()}catch{stop(Error('This browser cannot pause video preparation. Try Chrome or Edge.'));return}
      lastProgress=Math.max(lastProgress,progressValue());onProgress(lastProgress,'paused');
     }else{
      if(paused){
       try{if(recorder.state==='paused')recorder.resume()}catch{stop(Error('This browser cannot resume video preparation. Try Chrome or Edge.'));return}
       paused=false;onProgress(lastProgress,'active');
      }
      startActive()
     }
    };
    recordHandlers={ended,broken,hidden:visibility,stop};
    video.addEventListener('ended',ended);video.addEventListener('error',broken);document.addEventListener('visibilitychange',visibility);
    recorder.ondataavailable=e=>{if(e.data?.size){chunks.push(e.data);size+=e.data.size;if(size>MAX_UPLOAD)stop(Error('The video is still too large. Try a shorter clip.'))}};
    recorder.onerror=()=>stop(Error('The browser could not prepare this video. Try an MP4 clip or another browser.'));
    recorder.onstop=()=>{
     clearTimeout(finishTimer);
     if(failure)return reject(failure);
     if(!finished)return reject(Error('Video preparation was interrupted. Try again.'));
     const type=(recorder.mimeType||chunks[0]?.type||'').split(';')[0];
     if(!chunks.length||!['video/mp4','video/webm'].includes(type)||size>MAX_UPLOAD)return reject(Error('The resulting video is invalid or too large. Try a shorter MP4 clip.'));
     resolve(new Blob(chunks,{type}));
    };
    try{recorder.start(1000)}catch{finished=true;reject(Error('Unable to start the video encoder. Try another browser.'));return}
    visibility();
   });
   let blob=await recorded;
   // Retain an already-efficient MP4/WebM instead of enlarging it.
   if(['video/mp4','video/webm'].includes(file.type)&&file.size<=TARGET_BYTES&&file.size<=blob.size)blob=file;
   if(!blob.size||blob.size>MAX_UPLOAD)throw Error('The video is still too large. Try a shorter clip.');
   onProgress(100);return blob;
  }finally{
   clearInterval(drawTimer);clearTimeout(guardTimer);clearTimeout(finishTimer);
   if(recordHandlers){video.removeEventListener('ended',recordHandlers.ended);video.removeEventListener('error',recordHandlers.broken);document.removeEventListener('visibilitychange',recordHandlers.hidden)}
   if(recorder&&recorder.state!=='inactive')try{recorder.stop()}catch{}
   video.pause();try{source?.disconnect()}catch{}
   for(const item of [captured,canvasStream,destination?.stream])for(const track of item?.getTracks()||[])try{track.stop()}catch{}
   video.removeAttribute('src');try{video.load()}catch{}video.remove();URL.revokeObjectURL(url);
  }
 }
 g.NWMediaOptimizer={isVideo,isReady,settings,startAudio,closeAudio,prepareVideo};
})(globalThis);
