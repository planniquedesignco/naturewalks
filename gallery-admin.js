/* V65: gallery management using the existing authenticated backend and media bucket. */
(function(){
 let images=[],revision=null,dirty=false,busy=false,ready=false,message='',error=false,drag=-1;
 const panel=()=>document.querySelector('#galleryAdmin');
 const escText=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const svg=(path)=>`<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
 const icons={up:svg('M12 19V5m-6 6 6-6 6 6'),down:svg('M12 5v14m-6-6 6 6 6-6'),remove:svg('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6'),upload:svg('M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4')};
 const setStatus=(text,bad=false)=>{message=text;error=bad;const st=panel()?.querySelector('.ga-status');if(st){st.textContent=text;st.classList.toggle('ga-error',bad)}};
 function draw(){
  const p=panel();if(!p)return;
  p.innerHTML=`<div class="ga-heading"><div><h2>Gallery management</h2><p>Manage the photos displayed in Moments on the hill.</p></div><a href="/?page=gallery" target="_blank" rel="noopener" class="ga-live">View gallery ↗</a></div>
  <div class="ga-toolbar"><div><strong>${images.length}</strong> <span>${images.length===1?'image':'images'}</span><small>${dirty?'Unsaved changes':revision===null?'Existing photos · not yet managed':'Saved gallery'}</small></div><div class="ga-actions"><label class="ga-upload ${busy?'ga-disabled':''}">${icons.upload} Add images<input type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif" multiple ${busy||images.length>=1000?'disabled':''}></label><button type="button" data-ga="save" ${busy||(!dirty&&revision!==null)?'disabled':''}>Save changes</button><button type="button" class="secondary" data-ga="reload" ${busy?'disabled':''}>Reload</button></div></div>
  <p class="ga-hint">Choose multiple photos at once. Recommended: JPG, PNG or WebP, up to 30 MB each. Photos are automatically resized and compressed. Drag cards to reorder on desktop, or use the arrows on any device.</p>
  <p class="ga-status ${error?'ga-error':''}" role="status">${escText(message)}</p>
  <div class="ga-grid">${images.map((url,i)=>`<article class="ga-card" data-ga-index="${i}" draggable="${!busy}"><a class="ga-preview" href="${escText(url)}" target="_blank" rel="noopener" aria-label="Preview image ${i+1}"><img src="${escText(url)}" loading="lazy" alt="Gallery photo ${i+1}"></a><div class="ga-card-foot"><span class="ga-position">Photo ${i+1}</span><div class="ga-move"><button type="button" class="secondary" data-ga="up" aria-label="Move photo ${i+1} earlier" ${busy||i===0?'disabled':''}>${icons.up}</button><button type="button" class="secondary" data-ga="down" aria-label="Move photo ${i+1} later" ${busy||i===images.length-1?'disabled':''}>${icons.down}</button><button type="button" class="ga-remove" data-ga="remove" aria-label="Remove photo ${i+1}" ${busy?'disabled':''}>${icons.remove}</button></div></div></article>`).join('')||'<div class="ga-empty">No images in this gallery. Add photos to get started.</div>'}</div>`;
  p.querySelector('input[type=file]').onchange=e=>upload([...e.target.files]);
  p.onclick=e=>{
   const b=e.target.closest('button[data-ga]');if(!b||busy)return;
   const action=b.dataset.ga,i=Number(b.closest('[data-ga-index]')?.dataset.gaIndex);
   if(action==='save')save();else if(action==='reload'){if(!dirty||confirm('Discard unsaved gallery changes?'))load(true)}
   else if(action==='up')move(i,i-1);else if(action==='down')move(i,i+1);
   else if(action==='remove'&&confirm('Remove this photo from the gallery? Save changes to publish.')){images.splice(i,1);changed()}
  };
  for(const card of p.querySelectorAll('[data-ga-index]')){
   card.ondragstart=e=>{if(busy||e.target.closest('button')){e.preventDefault();return}drag=Number(card.dataset.gaIndex);e.dataTransfer.setData('text/plain',String(drag));e.dataTransfer.effectAllowed='move';card.classList.add('ga-dragging')};
   card.ondragover=e=>{if(drag>=0&&!busy){e.preventDefault();card.classList.add('ga-drop');e.dataTransfer.dropEffect='move'}};
   card.ondragleave=()=>card.classList.remove('ga-drop');
   card.ondrop=e=>{if(drag>=0&&!busy){e.preventDefault();const from=drag;drag=-1;move(from,Number(card.dataset.gaIndex))}};
   card.ondragend=()=>{drag=-1;p.querySelectorAll('.ga-dragging,.ga-drop').forEach(x=>x.classList.remove('ga-dragging','ga-drop'))};
  }
 }
 function changed(){dirty=true;message='Changes are not live until you save.';error=false;draw()}
 function move(from,to){if(from===to||from<0||to<0||to>=images.length||from>=images.length)return;images.splice(to,0,images.splice(from,1)[0]);changed()}
 async function load(force=false){
  if(busy||!panel())return;
  if(ready&&!force){draw();return}
  busy=true;panel().innerHTML='<p role="status">Loading gallery…</p>';
  try{const state=await NWGallery.load();images=state.images;revision=state.revision;ready=true;dirty=false;message=revision===null?'Save once to start managing the existing gallery.':'';error=false}
  catch(e){ready=false;panel().innerHTML='<h2>Gallery management</h2><p role="alert">'+escText(e.message)+'</p><button type="button" onclick="loadGalleryAdmin(true)">Try again</button>';return}
  finally{busy=false;if(ready)draw()}
 }
 async function prepare(file){
  if(!file.type.startsWith('image/')||!file.size||file.size>30*1024*1024)throw Error('Choose a supported image under 30 MB.');
  const image=await createImageBitmap(file);
  try{const scale=Math.min(1,1600/Math.max(image.width,image.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.82));if(!blob||blob.type!=='image/webp')throw Error('Image conversion failed. Try a JPG or PNG.');return blob}finally{image.close()}
 }
 async function upload(files){
  if(busy||!files.length)return;
  if(files.length>1000-images.length){setStatus('The gallery supports up to 1,000 images.',true);return}
  busy=true;message='Preparing photos…';error=false;draw();let count=0;const fails=[];
  for(let i=0;i<files.length;i++){
   try{setStatus('Preparing '+(i+1)+' of '+files.length+'…');const blob=await prepare(files[i]);const form=new FormData();form.append('file',blob,'gallery.webp');setStatus('Uploading '+(i+1)+' of '+files.length+'…');const response=await fetch('/api/backend?action=upload',{method:'POST',body:form});const j=await response.json();if(!response.ok||!NWGallery.valid(j.url))throw Error(j.error||'Upload failed');images.push(j.url);dirty=true;count++}
   catch(e){fails.push(files[i].name+': '+e.message)}
  }
  busy=false;message=count+' uploaded. '+(count?'Save changes to publish. ':'')+(fails.length?fails.join(' · '):'');error=!!fails.length;draw()
 }
 async function save(){
  if(busy)return;busy=true;message='Saving gallery…';error=false;draw();
  try{const state=await api('gallery-save',{images,revision});images=state.images;revision=state.revision;dirty=false;message='Gallery saved. The website now displays '+images.length+' photos.'}
  catch(e){error=true;message=e.message||'Unable to save gallery. Please retry.'}
  finally{busy=false;draw()}
 }
 window.loadGalleryAdmin=load;
 window.galleryAllowLeave=function(next){
  if(next==='gallery')return true;if(busy){report('Please wait for gallery loading or saving to complete.');return false}
  if(dirty&&!confirm('Discard unsaved gallery changes?'))return false;
  if(dirty){ready=false;dirty=false;images=[];revision=null}return true
 };
 window.addEventListener('beforeunload',e=>{if(dirty||busy){e.preventDefault();e.returnValue=''}});
})();
