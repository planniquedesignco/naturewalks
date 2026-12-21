/* Shared legacy gallery import and saved-gallery reader. */
(function(g){
 const original=[1,3,0,13,2,4,5,6,7,8,9,10,11,12,14,15];
 const path=n=>'/assets/photo-'+String(n).padStart(3,'0')+'.jpg';
 const valid=s=>typeof s==='string'&&(/^(\/assets\/photo-\d{3}\.jpg|\/api\/backend\?action=media&key=media\/[a-f0-9-]+\.webp)$/.test(s));
 async function legacy(){
  const exists=async n=>{
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
   try{const r=await fetch(path(n),{method:'HEAD',cache:'no-cache',signal:controller.signal});
    if(!r.ok&&r.status!==404)throw Error('Unable to check existing gallery photos. Please retry.');
    return r.ok&&/^image\//i.test(r.headers.get('content-type')||'');
   }finally{clearTimeout(timer)}
  };
  const found=[]; // preserve original visual order
  const initial=await Promise.all(original.map(exists));
  original.forEach((n,i)=>{if(initial[i])found.push(n)});
  let missing=0;
  for(let start=16;start<1000&&missing<16;start+=8){
   const batch=Array.from({length:Math.min(8,1000-start)},(_,i)=>start+i);
   const result=await Promise.all(batch.map(exists));
   result.forEach((ok,i)=>{if(ok){found.push(batch[i]);missing=0}else missing++});
  }
  return found.map(path);
 }
 async function load(){
  const r=await fetch('/api/backend?action=gallery',{cache:'no-store'});
  const j=await r.json();
  if(!r.ok)throw Error(j.error||'Unable to load gallery');
  if(j.images===null&&j.revision===null)return {images:await legacy(),revision:null};
  if(!Array.isArray(j.images)||!j.images.every(valid)||typeof j.revision!=='string')throw Error('Invalid gallery data');
  return j;
 }
 g.NWGallery={load,valid};
})(globalThis);
