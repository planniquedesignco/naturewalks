import '../../booking-rules.js';
const NW=globalThis.NWBookingRules;
const fail=(m,s=400)=>{throw Object.assign(new Error(m),{status:s})};
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const enc=new TextEncoder(),dec=new TextDecoder();
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b)));
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function key(env){if(typeof env.IC_ENCRYPTION_KEY!=='string'||env.IC_ENCRYPTION_KEY.length<32)fail('Participant identification storage is not configured. Please contact NatureWalks.',503);return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode(env.IC_ENCRYPTION_KEY)),{name:'AES-GCM'},false,['encrypt','decrypt'])}
async function seal(k,s){const iv=crypto.getRandomValues(new Uint8Array(12));return b64(iv)+'.'+b64(await crypto.subtle.encrypt({name:'AES-GCM',iv},k,enc.encode(s)))}
async function unseal(k,s){const [iv,data]=s.split('.');return dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv)},k,unb64(data)))}
const clean=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
const validPhone=(c,n)=>NW.phone(c,String(n||''));
const reservedSQL=`SELECT COALESCE(SUM(CAST(json_extract(payload,'$.request.local') AS INTEGER)+CAST(json_extract(payload,'$.request.foreign') AS INTEGER)),0) FROM bookings WHERE status<>'Cancelled' AND CAST(json_extract(payload,'$.package.id') AS INTEGER)=? AND json_extract(payload,'$.request.date')=?`;
export async function availability(db,p,date){if(!p||!NW.guid(p)||!NW.matchesDate(p,date))fail('Invalid walk or date');const row=await db.prepare('SELECT ('+reservedSQL+') AS booked').bind(p.id,date).first();return {remaining:Math.max(0,20-Number(row?.booked||0)),capacity:20};
}
export function publicBooking(b){const p=JSON.parse(b.payload);if(p.request?.participants)p.request.participants=p.request.participants.map(({icEncrypted,...v})=>v);return {...b,payload:JSON.stringify(p)}}
export async function revealIC(db,env,reference,index){const b=await db.prepare('SELECT payload FROM bookings WHERE reference=?').bind(reference).first();if(!b)fail('Booking not found',404);const p=JSON.parse(b.payload).request?.participants?.[index];if(!p||!p.icEncrypted)fail('No IC recorded',404);return {ic:await unseal(await key(env),p.icEncrypted)}}
// Fetch one booking's encrypted ICs only when an authenticated admin opens its participant list.
export async function revealICs(db,env,reference){
 const b=await db.prepare('SELECT payload FROM bookings WHERE reference=?').bind(reference).first();
 if(!b)fail('Booking not found',404);
 const list=JSON.parse(b.payload).request?.participants;
 if(!Array.isArray(list))return {participants:[]};
 const recorded=list.map((p,index)=>({p,index})).filter(({p})=>p?.icEncrypted);
 if(!recorded.length)return {participants:[]};
 const k=await key(env);
 const participants=await Promise.all(recorded.map(async({p,index})=>{
  try{const ic=await unseal(k,p.icEncrypted);return {index,ic:/^\d{12}$/.test(ic)?ic:null}}
  catch{return {index,ic:null}}
 }));
 return {participants};
}
export async function processBooking({db,env,d,packages,origin,notify,formOnly=false}){
 if(!Array.isArray(d.lines)||!d.lines.length||d.lines.length>20||formOnly&&d.lines.length!==1||JSON.stringify(d).length>1500000)fail('Invalid booking request');
 const name=clean(d.name,120),email=clean(d.email,254).toLowerCase(),phone=validPhone(d.phoneCountry,d.phoneNumber);
 if(!name||!phone||!/^\S+@\S+\.\S+$/.test(email))fail('Enter a valid name, email and international contact number.');
 const ps=(await packages()).map(NW.normalize),rows=[];let cryptoKey;
 for(const x of d.lines){
  const p=ps.find(p=>p.id===Number(x.id)&&p.published),l=Number(x.local),f=Number(x.foreign),n=l+f,a=Number(x.audio||0);
  if(!p||!Number.isInteger(l)||!Number.isInteger(f)||l<0||f<0||n<Math.max(1,p.minimum||1)||n>500||p.capacity&&n>p.capacity||!NW.matchesDate(p,x.date))fail('Invalid experience, scheduled date or participant count.');
  const guided=NW.guid(p),flow=NW.flow(p);if(formOnly?flow!=='form':!['guided','request'].includes(flow))fail('Please select the correct booking method for this experience.');
  if(!Number.isInteger(a)||a<0||a>n||!guided&&a)fail('Select at most one audio device per participant.');
  const raw=x.participants;if(!Array.isArray(raw)||raw.length!==l)fail('Enter participant details for every Malaysian participant.');
  const participants=[],ics=new Set();
  for(const person of raw){const pn=clean(person?.name,120);if(!pn)fail('Every Malaysian participant needs a full name.');const participant={name:pn,nationality:'Malaysian'};
   if(person.phoneNumber){const pp=validPhone(person.phoneCountry,person.phoneNumber);if(!pp)fail('Invalid participant contact number.');participant.phone=pp;}
   if(p.icRequired){const ic=String(person.ic||'').replace(/-/g,'');if(!/^\d{12}$/.test(ic)||ics.has(ic))fail('Enter a unique 12-digit IC for each Malaysian participant.');ics.add(ic);cryptoKey??=await key(env);participant.icEncrypted=await seal(cryptoKey,ic);participant.icLast4=ic.slice(-4);}
   participants.push(participant);
  }
  const amount=formOnly?null:NW.amount(p,l,f,a);if(!formOnly&&(amount===null||!Number.isSafeInteger(amount)||amount<0))fail('This rate requires an enquiry.');
  const ref='NW-'+hex(crypto.getRandomValues(new Uint8Array(8))).toUpperCase();
  rows.push({ref,p,amount,guided,request:{id:p.id,date:x.date,local:l,foreign:f,audio:a,audioUnitPrice:guided?NW.audioPrice:0,participants,name,email,phone,phoneCountry:d.phoneCountry,notes:clean(d.notes,2000),organisation:clean(d.organisation,150),bookingMethod:formOnly?'form':guided?'guided':'request'}})
 }
 const paid=rows.filter(b=>b.amount>0),total=paid.reduce((n,b)=>n+b.amount,0);
 if(total&&(!env.BILLPLZ_API_KEY||!env.BILLPLZ_COLLECTION_ID||!env.BILLPLZ_X_SIGNATURE))fail('Payment configuration missing. Please contact NatureWalks.',503);
 if(total&&total<100)fail('Minimum online payment is RM1.');
 // D1 batch is atomic. The conditional NOT NULL reference fails the entire batch when the
 // session capacity would be exceeded, including duplicate items in one cart.
 try{await db.batch(rows.map(b=>{const payload=JSON.stringify({package:b.p,request:b.request}),status=b.amount>0?'Creating':'Not required';
   if(b.guided)return db.prepare(`INSERT INTO bookings(reference,email,status,payload,amount,payment_status) VALUES(CASE WHEN (${reservedSQL})+?<=20 THEN ? ELSE NULL END,?,'Pending',?,?,?)`).bind(b.p.id,b.request.date,b.request.local+b.request.foreign,b.ref,email,payload,b.amount,status);
   return db.prepare("INSERT INTO bookings(reference,email,status,payload,amount,payment_status) VALUES(?,?,'Pending',?,?,?)").bind(b.ref,email,payload,b.amount,status);
 }))}catch(e){if(rows.some(b=>b.guided)&&/NOT NULL|constraint/i.test(String(e.message)))fail('This guided walk no longer has enough online places. Choose another date or reduce the group size.',409);throw e}
 let bill=null,payment_error=null;
 if(total){try{
  const host=env.BILLPLZ_MODE==='production'?'https://www.billplz.com':'https://www.billplz-sandbox.com';
  const form=new URLSearchParams({collection_id:env.BILLPLZ_COLLECTION_ID,email,name,amount:String(total),description:'NatureWalks '+paid[0].ref,callback_url:origin+'/api/backend?action=callback',redirect_url:origin+'/?page=lookup&reference='+paid[0].ref});
  const res=await fetch(host+'/api/v3/bills',{method:'POST',headers:{Authorization:'Basic '+btoa(env.BILLPLZ_API_KEY+':'),'Content-Type':'application/x-www-form-urlencoded'},body:form});
  if(!res.ok){if(res.status>=400&&res.status<500)await db.batch(paid.map(b=>db.prepare("UPDATE bookings SET payment_status='Unpaid' WHERE reference=? AND payment_status='Creating'").bind(b.ref)));throw Error('Payment provider rejected request')}
  const candidate=await res.json();if(!candidate.id||!candidate.url||new URL(candidate.url).origin!==host)throw Error('Invalid bill response');
  await db.batch(paid.map((b,i)=>db.prepare("UPDATE bookings SET bill_id=?,payment_url=?,payment_status='Awaiting payment' WHERE reference=?").bind(i===0?candidate.id:null,candidate.url,b.ref)));bill=candidate;
 }catch(e){payment_error='Booking saved, but online payment could not be opened. Please contact NatureWalks with your booking ID. Do not submit the booking again.'}}
 for(const b of rows){const subject=formOnly?'NatureWalks | Booking request received':'NatureWalks | Booking received',summary=b.p.name+' on '+b.request.date+' · '+(b.request.local+b.request.foreign)+' participants. Reference: '+b.ref;
  await notify(env,db,b.ref,email,subject,summary+' '+(formOnly?'Our team will contact you within 48 hours.':'Your booking is awaiting confirmation.')+(payment_error&&b.amount>0?' '+payment_error:''));
  if(env.BOOKING_EMAIL)await notify(env,db,b.ref,env.BOOKING_EMAIL,formOnly?'NatureWalks | New booking form':'NatureWalks | New booking received',summary+' Sign in to the management portal to view booking details.');
 }
 return {references:rows.map(b=>b.ref),payment_url:bill?.url||null,payment_error};
}

export async function recordWalkIn(db,packages,d){
 const p=(await packages()).map(NW.normalize).find(p=>p.id===Number(d.id)&&p.published&&NW.guid(p));
 const l=Number(d.local),f=Number(d.foreign),n=l+f;
 if(!p||!NW.matchesDate(p,d.date)||!Number.isInteger(l)||!Number.isInteger(f)||l<0||f<0||n<1||n>20)fail('Select a valid guided walk, date and headcount.');
 const ref='NW-'+hex(crypto.getRandomValues(new Uint8Array(8))).toUpperCase(),payload=JSON.stringify({package:p,request:{id:p.id,date:d.date,local:l,foreign:f,audio:0,name:'Recorded walk-in attendance',bookingMethod:'walk-in-record',notes:clean(d.notes,500)}});
 try{await db.prepare(`INSERT INTO bookings(reference,email,status,payload,amount,payment_status) VALUES(CASE WHEN (${reservedSQL})+?<=20 THEN ? ELSE NULL END,'','Confirmed',?,0,'Not required')`).bind(p.id,d.date,n,ref,payload).run()}catch(e){if(/NOT NULL|constraint/i.test(String(e.message)))fail('Not enough places in this session. Check existing reservations.',409);throw e}
 return {reference:ref}
}
