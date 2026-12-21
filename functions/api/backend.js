import {availability,processBooking,publicBooking,revealIC,revealICs,recordWalkIn} from './booking-v40.js';
const NW=globalThis.NWBookingRules;
const json=(x,status=200,headers={})=>Response.json(x,{status,headers:{'Cache-Control':'no-store',...headers}});
const fail=(m,s=400)=>{throw Object.assign(new Error(m),{status:s})};
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const hash=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
const equal=(a,b)=>{if(a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0};
export async function onRequest({request:r,env}){try{
const db=env.DB,u=new URL(r.url),a=u.searchParams.get('action'),post=r.method==='POST';if(!db)fail('Database binding missing',503);
if(a==='callback'){if(!post)fail('Method not allowed',405);if(!env.BILLPLZ_X_SIGNATURE)fail('Payment not configured',503);const f=Object.fromEntries(await r.formData()),sig=f.x_signature||'';delete f.x_signature;const source=Object.keys(f).map(k=>k+f[k]).sort((a,b)=>a.toLowerCase().localeCompare(b.toLowerCase(),'en')).join('|');const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.BILLPLZ_X_SIGNATURE),{name:'HMAC',hash:'SHA-256'},false,['sign']);if(!equal(hex(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(source))),sig.toLowerCase()))fail('Invalid signature',403);const b=await db.prepare('SELECT * FROM bookings WHERE bill_id=?').bind(f.id).first();if(!b)fail('Unknown bill',404);const group=(await db.prepare('SELECT * FROM bookings WHERE payment_url=? AND amount>0').bind(b.payment_url).all()).results;const total=group.reduce((n,x)=>n+x.amount,0);if(f.paid==='true'&&Number(f.paid_amount)===total&&total>0){const changed=await db.prepare("UPDATE bookings SET payment_status='Paid' WHERE payment_url=? AND amount>0 AND payment_status<>'Paid'").bind(b.payment_url).run();if(changed.meta.changes){await notify(env,db,b.reference,b.email,'NatureWalks | Payment received','Payment received for '+group.map(x=>x.reference).join(', ')+'. Your trip is awaiting confirmation.');if(env.BOOKING_EMAIL)await notify(env,db,b.reference,env.BOOKING_EMAIL,'NatureWalks | New paid booking','Payment received for '+group.map(x=>x.reference).join(', '));}}return json({ok:true});}
if(post&&r.headers.get('Origin')!==u.origin)fail('Invalid origin',403);const d=post&&a!=='upload'?await r.json():{};const now=Math.floor(Date.now()/1000);const token=r.headers.get('Cookie')?.match(/(?:^|;\s*)nw_session=([a-f0-9]+)/)?.[1]||'';const auth=token&&await db.prepare('SELECT token FROM sessions WHERE token=? AND expires>?').bind(await hash(token),now).first();
const packages=async()=>JSON.parse((await db.prepare("SELECT payload FROM settings WHERE name='packages'").first())?.payload||'[]');
if(a==='media'&&!post)return await serveMedia(r,u,env);
const galleryState=async()=>{
 const row=await db.prepare("SELECT payload FROM settings WHERE name='gallery'").first();
 return row?{images:JSON.parse(row.payload),revision:await hash(row.payload),payload:row.payload}:{images:null,revision:null,payload:null};
};
if(a==='gallery'&&r.method==='GET'){const {images,revision}=await galleryState();return json({images,revision});}

const testimonials=async()=>JSON.parse((await db.prepare("SELECT payload FROM settings WHERE name='testimonials'").first())?.payload||JSON.stringify([{"id": "1", "name": "Family from Singapore", "country": "Singapore", "experience": "", "date": "", "quote": "We came for the view, we stayed for the stories. KP made the forest come alive.", "published": true}, {"id": "2", "name": "Visitor", "country": "China", "experience": "Night Walk", "date": "October 2026", "quote": "The Night Walk was the highlight of our Penang trip. We saw a flying lemur!", "published": true}, {"id": "3", "name": "Sunil Kukreja", "country": "USA", "experience": "EPH Package", "date": "November 2026", "quote": "It was a pleasure for my wife and I to speak with you this morning on Penang Hill regarding your volunteering efforts. We were so impressed by all that your colleagues and you do for the environment. We did also explore the Edgecliff Gallery and were very impressed by the exhibits there. They have done a wonderful job with the gallery. Incidentally, I noticed you were featured in one of the videos in the gallery! We're honored to have met you, and wish you continued success. Until next time, take care.", "published": true}, {"id": "4", "name": "Noorsusara Abdullah Pasek", "country": "Malaysia", "experience": "Student Excursion", "date": "October 2026", "quote": "Suggested for Schools as the Guide gives a lot of good information on Bendera Hill (Penang Hill). A fruitful lesson to the kids.", "published": true}, {"id": "5", "name": "Yew Pun Pak", "country": "Malaysia", "experience": "1825 Moniot Heritage Trail", "date": "October 2026", "quote": "This Moniot Trail walk has been on my must-do list for a long time. Thank you NatureWalks for organising this event. My Wife and I truly enjoyed the walk. We also wish to register our appreciation to Sugu for being the lead guide and his detailed explanation on the flora and fauna. Thank you too to Angel for her patience in talking care of us. We look forward to more activities!", "published": true}, {"id": "6", "name": "Raymond & Family", "country": "Malaysia, Australia and Singapore", "experience": "Nature Camping", "date": "September 2026", "quote": "We had a lovely time at NGF Penang Hill. A beautiful, peaceful place surrounded by nature, with wonderful experiences, good foods and warm hospitality. Thanks for the refreshing and memorable Penang Hill Camping. Be back again with our group.", "published": true}]));
if(a==='testimonials'&&!post)return json((await testimonials()).filter(t=>t.published));
if(a==='packages'&&!post)return json((await packages()).filter(p=>p.published).map(NW.normalize));
if(a==='login'&&post){if(!env.ADMIN_PASSWORD||env.ADMIN_PASSWORD.length<16)fail('Admin password not configured',503);const ip=r.headers.get('CF-Connecting-IP')||'unknown';const limit=await db.prepare('SELECT * FROM login_attempts WHERE ip=?').bind(ip).first();if(limit&&limit.expires>now&&limit.count>=8)fail('Try again in 15 minutes',429);await db.prepare('INSERT INTO login_attempts VALUES(?,1,?) ON CONFLICT(ip) DO UPDATE SET count=CASE WHEN expires>? THEN count+1 ELSE 1 END, expires=CASE WHEN expires>? THEN expires ELSE excluded.expires END').bind(ip,now+900,now,now).run();if(!equal(await hash(String(d.password||'')),await hash(env.ADMIN_PASSWORD)))fail('Invalid password',403);const t=hex(crypto.getRandomValues(new Uint8Array(32)));await db.prepare('INSERT INTO sessions VALUES(?,?)').bind(await hash(t),now+28800).run();await db.prepare('DELETE FROM login_attempts WHERE ip=?').bind(ip).run();return json({ok:true},200,{'Set-Cookie':`nw_session=${t}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=28800`});}
if(a==='availability'&&post){const p=(await packages()).map(NW.normalize).find(p=>p.id===Number(d.id)&&p.published);return json(await availability(db,p,d.date));}
if(['checkout','booking-request'].includes(a)&&post)return json(await processBooking({db,env,d,packages,origin:u.origin,notify,formOnly:a==='booking-request'}));
if(a==='book'&&post)fail('Please refresh the website and use the updated booking form.',409);
if(a==='lookup'&&post){const ref=String(d.reference||'').trim().toUpperCase();if(!/^NW-[A-F0-9]{16}$/.test(ref))fail('Booking not found',404);const b=await db.prepare('SELECT reference,status,payment_status,payment_url FROM bookings WHERE reference=?').bind(ref).first();if(!b)fail('Booking not found',404);if(b.status==='Cancelled'||b.payment_status==='Paid')b.payment_url=null;return json(b);}
if(!auth)fail('Login required',401);
if(a==='gallery-save'&&post){
 const images=d.images;
 const valid=s=>typeof s==='string'&&/^(\/assets\/photo-\d{3}\.jpg|\/api\/backend\?action=media&key=media\/[a-f0-9-]+\.webp)$/.test(s);
 if(!Array.isArray(images)||images.length>1000||!images.every(valid)||new Set(images).size!==images.length)fail('Invalid gallery images');
 const old=await galleryState();
 if(d.revision!==old.revision)fail('Gallery was changed by another administrator. Reload before saving.',409);
 const payload=JSON.stringify(images);
 const added=images.filter(s=>s.startsWith('/api/')&&!(old.images||[]).includes(s));
 if(added.length&&!env.MEDIA)fail('Media storage not configured',503);
 for(let i=0;i<added.length;i+=8){
  const checks=await Promise.all(added.slice(i,i+8).map(s=>env.MEDIA.head(s.split('key=')[1])));
  if(checks.some(x=>!x))fail('An uploaded image could not be found. Upload it again.');
 }
 const saved=old.payload===null?await db.prepare("INSERT OR IGNORE INTO settings(name,payload) VALUES('gallery',?)").bind(payload).run():await db.prepare("UPDATE settings SET payload=? WHERE name='gallery' AND payload=?").bind(payload,old.payload).run();
 if(!saved.meta.changes)fail('Gallery was changed by another administrator. Reload before saving.',409);
 return json({images,revision:await hash(payload)});
}

if(a==='record-walk-in'&&post)return json(await recordWalkIn(db,packages,d));
if(a==='participant-ic'&&post)return json(await revealIC(db,env,String(d.reference||''),Number(d.index)));
if(a==='participant-ics'&&post){const ref=String(d.reference||'').trim();if(!ref||ref.length>80)fail('Booking not found',404);return json(await revealICs(db,env,ref));}
if(a==='testimonials-admin'&&!post)return json(await testimonials());
if(a==='testimonials-save'&&post){const list=d.testimonials;if(!Array.isArray(list)||list.length>200||JSON.stringify(list).length>500000)fail('Invalid testimonials');const ids=new Set();for(const t of list){if(!t||typeof t.id!=='string'||ids.has(t.id)||typeof t.published!=='boolean'||!['name','country','experience','date','quote'].every(k=>typeof t[k]==='string'&&t[k].length<=(k==='quote'?5000:200))||!t.name.trim()||!t.quote.trim())fail('Invalid testimonial');ids.add(t.id);}await db.prepare("INSERT INTO settings VALUES('testimonials',?) ON CONFLICT(name) DO UPDATE SET payload=excluded.payload").bind(JSON.stringify(list)).run();return json({ok:true});}

if(a==='upload'&&post){if(!env.MEDIA)fail('Media storage not configured',503);const file=(await r.formData()).get('file');const types={'image/webp':'webp','video/mp4':'mp4','video/webm':'webm'};if(!file||!Object.hasOwn(types,file.type)||!file.size||file.size>20*1024*1024)fail('Unsupported file or file too large');const key='media/'+crypto.randomUUID()+'.'+types[file.type];await env.MEDIA.put(key,file.stream(),{httpMetadata:{contentType:file.type}});return json({url:'/api/backend?action=media&key='+key});}
if(a==='email-log'&&!post)return json((await db.prepare('SELECT * FROM email_log ORDER BY id DESC LIMIT 500').all()).results);
if(a==='reports'&&!post)return json((await db.prepare('SELECT reference,status,payment_status,amount,created_at,payload FROM bookings ORDER BY id DESC LIMIT 10000').all()).results.map(publicBooking));
const categoryDefaults=['Daily walks','Special walks','Private tours','Corporate','Education','Adventure','Nature Camping','Other'];
const getCategories=async()=>{const row=await db.prepare("SELECT payload FROM settings WHERE name='categories'").first();return [...new Set([...(row?JSON.parse(row.payload):categoryDefaults),...(await packages()).map(p=>p.category)])].filter(Boolean)};
if(a==='categories'&&!post)return json(await getCategories());
if(a==='categories'&&post){const list=await getCategories();const name=String(d.name||'').trim();if(!name||name.length>80)fail('Invalid category');if(d.operation==='add'){if(!list.some(c=>c.toLowerCase()===name.toLowerCase()))list.push(name);}else if(d.operation==='remove'){if((await packages()).some(p=>p.category===name))fail('Reassign saved experiences before removing this category');const i=list.indexOf(name);if(i>=0)list.splice(i,1);if(!list.length)fail('Keep at least one category');}else fail('Invalid operation');await db.prepare("INSERT INTO settings VALUES('categories',?) ON CONFLICT(name) DO UPDATE SET payload=excluded.payload").bind(JSON.stringify(list)).run();return json(list);}
if(a==='admin'&&!post)return json({packages:(await packages()).map(NW.normalize),categories:await getCategories(),bookings:(await db.prepare('SELECT * FROM bookings ORDER BY id DESC LIMIT 1000').all()).results.map(publicBooking),icConfigured:typeof env.IC_ENCRYPTION_KEY==='string'&&env.IC_ENCRYPTION_KEY.length>=32,paymentConfigured:!!(env.BILLPLZ_API_KEY&&env.BILLPLZ_COLLECTION_ID&&env.BILLPLZ_X_SIGNATURE),sandbox:env.BILLPLZ_MODE!=='production'});
if(!post)fail('Method not allowed',405);
if(a==='logout'){await db.prepare('DELETE FROM sessions WHERE token=?').bind(await hash(token)).run();return json({ok:true},200,{'Set-Cookie':'nw_session=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0'});}
if(a==='save'){if(!Array.isArray(d.packages)||d.packages.length>500||JSON.stringify(d.packages).length>500000)fail('Invalid packages');const ids=new Set();for(const p of d.packages){if(!Number.isSafeInteger(p.id)||ids.has(p.id)||!p.name?.trim()||!p.category?.trim()||!['request','walk-in','whatsapp','form'].includes(p.mode)||!['price','foreign','capacity','minimum'].every(k=>p[k]===null||(typeof p[k]==='number'&&Number.isFinite(p[k])&&p[k]>=0))||(p.image!=null&&p.image!==''&&(typeof p.image!=='string'||! /^(assets\/[\w./-]+|https:\/\/[^\s]+|\/api\/backend\?action=media&key=media\/[a-f0-9-]+\.webp)$/.test(p.image))))fail('Invalid service fields');if(p.coverVideo!=null&&p.coverVideo!==''&&(typeof p.coverVideo!=='string'||!Array.isArray(p.media)||!p.media.includes(p.coverVideo)||!/^(?:assets\/[\w./-]+\.(?:mp4|webm)|https:\/\/[^\s?#]+\.(?:mp4|webm)(?:[?#][^\s]*)?|\/api\/backend\?action=media&key=media\/[a-f0-9-]+\.(?:mp4|webm))$/i.test(p.coverVideo)))fail('Choose a video from the experience media');if(p.priceDisplay==='range'&&(!Number.isFinite(p.priceMin)||!Number.isFinite(p.priceMax)||p.priceMin<0||p.priceMax<p.priceMin))fail('Invalid price range');if(p.icRequired!=null&&typeof p.icRequired!=='boolean')fail('Invalid IC requirement');ids.add(p.id);}await db.prepare("INSERT INTO settings VALUES('packages',?) ON CONFLICT(name) DO UPDATE SET payload=excluded.payload").bind(JSON.stringify(d.packages)).run();return json({ok:true});}
if(a==='status'){if(!['Pending','Confirmed','Cancelled','Completed'].includes(d.status))fail('Invalid status');const b=await db.prepare('SELECT * FROM bookings WHERE reference=?').bind(d.reference).first();if(!b)fail('Booking not found',404);if(b.status==='Cancelled'&&d.status!=='Cancelled'&&NW.guid(JSON.parse(b.payload).package))fail('Cancelled guided-walk bookings cannot be reopened. Create a new reservation to check capacity.');const changed=await db.prepare('UPDATE bookings SET status=? WHERE reference=? AND status<>?').bind(d.status,d.reference,d.status).run();if(changed.meta.changes&&b.email&&['Confirmed','Cancelled'].includes(d.status)){const free=b.amount===0;await notify(env,db,b.reference,b.email,'NatureWalks | Booking '+d.status.toLowerCase(), 'Booking '+b.reference+' is '+d.status.toLowerCase()+'. '+(d.status==='Confirmed'?(free?'No payment required. Your trip is confirmed.':(b.payment_status==='Paid'?'Your payment has been received. Your trip is confirmed.':'Availability approved. Please complete payment if required.')):'Please contact our team for assistance.'));}return json({ok:true});}
if(a==='bill'){if(!env.BILLPLZ_API_KEY||!env.BILLPLZ_COLLECTION_ID||!env.BILLPLZ_X_SIGNATURE)fail('Configure Billplz secrets first',503);const b=await db.prepare('SELECT * FROM bookings WHERE reference=?').bind(d.reference).first();if(!b||b.status!=='Confirmed'||!b.amount||b.amount<100||b.payment_status==='Paid')fail('Confirm a priced booking first');if(b.payment_url)return json({url:b.payment_url});const lock=await db.prepare("UPDATE bookings SET payment_status='Creating' WHERE reference=? AND payment_status='Unpaid' AND bill_id IS NULL").bind(b.reference).run();if(!lock.meta.changes)fail('Bill creation already started; reconcile in Billplz before retrying',409);const p=JSON.parse(b.payload);const host=env.BILLPLZ_MODE==='production'?'https://www.billplz.com':'https://www.billplz-sandbox.com';const form=new URLSearchParams({collection_id:env.BILLPLZ_COLLECTION_ID,email:b.email,name:p.request.name,amount:String(b.amount),description:'NatureWalks '+b.reference,callback_url:u.origin+'/api/backend?action=callback',redirect_url:u.origin+'/?page=lookup'});const res=await fetch(host+'/api/v3/bills',{method:'POST',headers:{Authorization:'Basic '+btoa(env.BILLPLZ_API_KEY+':'),'Content-Type':'application/x-www-form-urlencoded'},body:form});if(!res.ok)fail('Billplz rejected request; reconcile before retrying',502);const bill=await res.json();await db.prepare("UPDATE bookings SET bill_id=?,payment_url=?,payment_status='Awaiting payment' WHERE reference=?").bind(bill.id,bill.url,b.reference).run();await notify(env,db,b.reference,b.email,'NatureWalks | Payment link','Complete payment for '+b.reference+': '+bill.url);return json({url:bill.url});}
fail('Unknown action',404);
}catch(e){return json({error:e.status?e.message:'Backend unavailable. Check database installation and configuration.'},e.status||500)}}

async function notify(env,db,ref,to,subject,text){let status='Not configured';try{if(env.RESEND_API_KEY&&env.EMAIL_FROM){const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:env.EMAIL_FROM,to:[to],subject,text})});status=r.ok?'Accepted':'Failed';}}catch{status='Failed'}try{await db.prepare('INSERT INTO email_log(reference,recipient,subject,status) VALUES(?,?,?,?)').bind(ref,to,subject,status).run()}catch{}}

// Serve byte ranges so mobile browsers and video players can load and seek
// without downloading an entire R2 object for every range request.
async function serveMedia(r,u,env){
 const key=u.searchParams.get('key')||'';
 if(!/^media\/[a-f0-9-]+\.(webp|mp4|webm)$/.test(key)||!env.MEDIA)fail('Not found',404);
 if(!['GET','HEAD'].includes(r.method))fail('Method not allowed',405);
 const mime={'webp':'image/webp','mp4':'video/mp4','webm':'video/webm'}[key.split('.').pop()];
 const headers=new Headers({'Content-Type':mime,'Cache-Control':'public, max-age=31536000, immutable','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes'});
 const metadata=o=>{if(o.httpEtag)headers.set('ETag',o.httpEtag);if(Number.isSafeInteger(o.size))headers.set('Content-Length',String(o.size))};
 const rangeHeader=r.headers.get('Range');
 if(rangeHeader||r.method==='HEAD'){
  const info=await env.MEDIA.head(key);if(!info)fail('Not found',404);metadata(info);
  if(r.method==='HEAD')return new Response(null,{status:200,headers});
  const ifRange=r.headers.get('If-Range');
  if(!ifRange||ifRange===info.httpEtag){
   const m=rangeHeader.trim().match(/^bytes=(\d*)-(\d*)$/i),size=info.size;
   let start=NaN,end=NaN;
   if(m&&(m[1]||m[2])){
    if(m[1]){start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),size-1):size-1}
    else{const n=Number(m[2]);if(Number.isSafeInteger(n)&&n>0){start=Math.max(0,size-n);end=size-1}}
   }
   if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start){
    headers.set('Content-Range','bytes */'+size);headers.set('Content-Length','0');return new Response(null,{status:416,headers})
   }
   const length=end-start+1,o=await env.MEDIA.get(key,{range:{offset:start,length}});if(!o)fail('Not found',404);
   headers.set('Content-Range','bytes '+start+'-'+end+'/'+size);headers.set('Content-Length',String(length));
   return new Response(o.body,{status:206,headers})
  }
 }
 const o=await env.MEDIA.get(key);if(!o)fail('Not found',404);metadata(o);
 return new Response(o.body,{status:200,headers})
}
