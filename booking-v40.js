/* V40 front-end booking forms */
const NW=globalThis.NWBookingRules;
const countryNames=new Intl.DisplayNames(['en'],{type:'region'});
const countriesOrder=Object.keys(NW.countries).sort((a,b)=>a==='MY'?-1:b==='MY'?1:countryNames.of(a).localeCompare(countryNames.of(b)));
const flagCodes=Object.keys(NW.countries);
function flagMarkup(code){const i=flagCodes.indexOf(code);return `<span class="nw-country-flag" aria-hidden="true" style="background-position:-${(i%16)*24}px -${Math.floor(i/16)*18}px"></span>`}
function countryDisplay(code){return flagMarkup(code)+`<span>+${NW.countries[code]}</span>`}
function phoneField(prefix='phone',label='Contact number',optional=false){
 return `<div class="nw-phone-field"><span>${esc(label)}${optional?' (optional)':' *'}</span><div class="nw-phone-row"><div class="nw-country-picker"><select name="${prefix}Country" aria-label="Country calling code" autocomplete="tel-country-code" hidden>${countriesOrder.map(k=>`<option value="${k}" ${k==='MY'?'selected':''}>+${NW.countries[k]} · ${esc(countryNames.of(k))}</option>`).join('')}</select><button type="button" class="nw-country-toggle" data-country-toggle aria-label="Country calling code: Malaysia +60" aria-expanded="false">${countryDisplay('MY')}<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button><div class="nw-country-popup" data-country-popup hidden><input type="search" class="nw-country-search" placeholder="Search country / code" aria-label="Search country or code" autocomplete="off"><div class="nw-country-options" role="listbox" aria-label="Country calling code"></div></div></div><input type="tel" name="${prefix}Number" aria-label="${esc(label)}" inputmode="numeric" autocomplete="tel-national" placeholder="123456789" maxlength="15" ${optional?'':'required'}></div></div>`
}
function bindPhones(form){
 form.querySelectorAll('.nw-phone-field').forEach(el=>{
  if(el.dataset.bound)return;el.dataset.bound='1';
  const c=el.querySelector('select'),n=el.querySelector('input[type=tel]'),picker=el.querySelector('.nw-country-picker'),toggle=picker.querySelector('[data-country-toggle]'),popup=picker.querySelector('[data-country-popup]'),search=popup.querySelector('input'),options=popup.querySelector('.nw-country-options');
  const paintToggle=()=>{toggle.innerHTML=countryDisplay(c.value)+'<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>';toggle.setAttribute('aria-label','Country calling code: '+countryNames.of(c.value)+' +'+NW.countries[c.value]);};
  const sync=()=>{const v=n.value.replace(/\D/g,'');n.value=['IT','VA','CI','SM'].includes(c.value)?v:v.replace(/^0+/,'');n.setCustomValidity(n.value&&!NW.phoneValid(c.value,n.value)?(c.value==='MY'?'Enter a valid Malaysian mobile number beginning with 1 (9–10 digits).':'Enter a valid national contact number for this country.'):'');n.placeholder=c.value==='MY'?'123456789':'National number';paintToggle();};
  const paint=()=>{const q=search.value.trim().toLowerCase();const found=countriesOrder.filter(k=>!q||countryNames.of(k).toLowerCase().includes(q)||k.toLowerCase()===q||('+'+NW.countries[k]).includes(q));options.innerHTML=found.map(k=>`<button type="button" role="option" aria-selected="${k===c.value}" aria-label="${esc(countryNames.of(k))} +${NW.countries[k]}" title="${esc(countryNames.of(k))}" data-country-choice="${k}" tabindex="-1">${countryDisplay(k)}</button>`).join('')||'<p>No matches</p>';};
  const close=(focus=false)=>{popup.hidden=true;toggle.setAttribute('aria-expanded','false');if(focus)toggle.focus();};
  const open=()=>{document.querySelectorAll('[data-country-popup]:not([hidden])').forEach(other=>{if(other!==popup){other.hidden=true;other.closest('.nw-country-picker').querySelector('[data-country-toggle]').setAttribute('aria-expanded','false')}});popup.hidden=false;toggle.setAttribute('aria-expanded','true');search.value='';paint();search.focus();};
  toggle.addEventListener('click',()=>popup.hidden?open():close(true));search.addEventListener('input',paint);search.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();options.querySelector('button')?.click()}});
  options.addEventListener('click',e=>{const b=e.target.closest('[data-country-choice]');if(!b)return;c.value=b.dataset.countryChoice;sync();close(true);});
  picker.addEventListener('keydown',e=>{if(e.key==='Escape'&&!popup.hidden){e.preventDefault();close(true);return}if(!['ArrowDown','ArrowUp'].includes(e.key))return;e.preventDefault();if(popup.hidden){open();return}const buttons=[...options.querySelectorAll('button')];if(!buttons.length)return;const i=buttons.indexOf(document.activeElement),next=i===-1?(e.key==='ArrowUp'?buttons.length-1:0):Math.max(0,Math.min(buttons.length-1,i+(e.key==='ArrowDown'?1:-1)));buttons[next].focus();});
  picker.addEventListener('focusout',()=>setTimeout(()=>{if(!picker.contains(document.activeElement))close()},0));
  n.addEventListener('invalid',()=>{const details=n.closest('details');if(details)details.open=true});c.addEventListener('change',sync);n.addEventListener('input',sync);sync();
 })
}
document.addEventListener('pointerdown',e=>{document.querySelectorAll('[data-country-popup]:not([hidden])').forEach(p=>{const picker=p.closest('.nw-country-picker');if(!picker.contains(e.target)){p.hidden=true;picker.querySelector('[data-country-toggle]').setAttribute('aria-expanded','false')}})});
function phoneData(form,prefix='phone'){const c=form.elements[prefix+'Country']?.value,n=form.elements[prefix+'Number']?.value||'';return {country:c,number:n,phone:NW.phone(c,n)}}
const countText=(l,f)=>`${l+f} participant${l+f===1?'':'s'} · ${l} Malaysian · ${f} Non-Malaysian`;
function participantFields(p,idx,l,f,editable=false,line={}){
 const n=l+f,min=Math.max(1,+p.minimum||1),max=Math.min(500,+p.capacity||500),canRemove=n>min;
 const adjust=(kind,value,canAdd)=>`<div class="nw-quantity"><button type="button" data-adjust="${kind}" data-delta="-1" aria-label="Remove one ${kind==='local'?'Malaysian':'non-Malaysian'} participant" ${!value||!canRemove?'disabled':''}>−</button><output>${value}</output><button type="button" data-adjust="${kind}" data-delta="1" aria-label="Add one ${kind==='local'?'Malaysian':'non-Malaysian'} participant" ${n>=max||!canAdd?'disabled':''}>+</button></div>`;
 const localRate=NW.guid(p)||p.price!=null,foreignRate=NW.guid(p)||p.foreign!=null;
 return `<details class="nw-participants nw-participant-group" data-part-group="${idx}"><summary class="nw-group-summary"><div><h4>${esc(p.name)}</h4><small>${line.date?esc(line.date)+' · ':''}${countText(l,f)}</small></div><span class="nw-group-chevron" aria-hidden="true"></span></summary><div class="nw-group-content">${editable?`<div class="nw-quantity-grid"><div class="nw-quantity-item"><span>Malaysian</span>${adjust('local',l,localRate)}</div><div class="nw-quantity-item"><span>Non-Malaysian</span>${adjust('foreign',f,foreignRate)}</div></div><p class="nw-group-limits">Minimum ${min} · Maximum ${max}</p>${NW.guid(p)?`<div class="nw-audio-quantity"><span>Audio devices <small>RM10 each</small></span><div class="nw-quantity"><button type="button" data-audio-adjust="-1" aria-label="Remove audio device" ${!+line.audio?'disabled':''}>−</button><output>${Math.min(n,+line.audio||0)}</output><button type="button" data-audio-adjust="1" aria-label="Add audio device" ${(+line.audio||0)>=n?'disabled':''}>+</button></div></div>`:''}<p class="nw-group-feedback nw-book-error" role="status"></p>`:''}
 ${l?`<div class="nw-person-list">${Array.from({length:l},(_,i)=>`<div class="nw-person-row" data-person="${i}"><details class="nw-person-details"><summary><div><strong>Participant ${i+1}</strong><small class="nw-person-name">Enter details</small></div><span class="nw-person-chevron" aria-hidden="true"></span></summary><div class="nw-person-fields"><label class="field">Full name *<input name="part-${idx}-${i}-name" required maxlength="120" autocomplete="off"></label>${p.icRequired?`<label class="field">IC number *<input name="part-${idx}-${i}-ic" type="text" inputmode="numeric" maxlength="12" pattern="[0-9]{12}" data-ic-digits title="Enter exactly 12 digits, no letters or symbols" placeholder="12-digit Malaysian IC" autocomplete="off" required></label>`:''}<details data-part-phone="part-${idx}-${i}-phone"><summary>Separate contact number (optional)</summary></details></div></details>${editable?`<button type="button" class="nw-person-delete" data-person-delete="${i}" aria-label="Remove participant ${i+1}" ${!canRemove?'disabled':''}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg></button>`:''}</div>`).join('')}</div>`:''}
 ${f?`<div class="nw-foreign-count"><strong>${f} Non-Malaysian participant${f===1?'':'s'}</strong><small>Individual identification is not required.</small></div>`:''}</div></details>`
}
function captureGroup(group){
 return {open:!!group?.open,persons:[...group?.querySelectorAll('[data-person]')||[]].map(row=>{
  const det=row.querySelector('.nw-person-details'),phone=row.querySelector('[data-part-phone]'),prefix=phone.dataset.partPhone;
  return {open:det.open,phoneOpen:phone.open,name:row.querySelector('[name$="-name"]').value,ic:row.querySelector('[name$="-ic"]')?.value||'',country:row.querySelector('[name="'+prefix+'Country"]')?.value||'',number:row.querySelector('[name="'+prefix+'Number"]')?.value||''};
 })};
}
function restoreGroup(group,draft,form){
 if(!group||!draft)return;group.open=draft.open;
 group.querySelectorAll('[data-person]').forEach((row,i)=>{const d=draft.persons[i];if(!d)return;const det=row.querySelector('.nw-person-details'),phone=row.querySelector('[data-part-phone]');row.querySelector('[name$="-name"]').value=d.name;const ic=row.querySelector('[name$="-ic"]');if(ic)ic.value=d.ic;det.open=d.open;row.querySelector('.nw-person-name').textContent=d.name.trim()||'Enter details';
 if(d.phoneOpen||d.number||d.country){phone.insertAdjacentHTML('beforeend',phoneField(phone.dataset.partPhone,'Participant mobile',true));phone.querySelector('select').value=d.country||'MY';phone.querySelector('input[type=tel]').value=d.number;phone.open=d.phoneOpen;}
 });bindPhones(form);
}
function bindParticipantForms(form){
 if(form.dataset.participantBound)return;form.dataset.participantBound='1';
 // V59: reject non-digit typing, paste and drop; preserve leading zeros.
 // Delegated events also cover rows added dynamically at checkout.
 const isIC=target=>target.matches?.('input[data-ic-digits]');
 const validPartial=value=>/^[0-9]{0,12}$/.test(value);
 const lastIC=new WeakMap();
 const remember=target=>{if(isIC(target)&&validPartial(target.value))lastIC.set(target,target.value)};
 form.addEventListener('focusin',e=>remember(e.target));
 form.addEventListener('beforeinput',e=>{
  if(!isIC(e.target))return;remember(e.target);
  if(e.data!=null&&/[^0-9]/.test(e.data))e.preventDefault()
 });
 for(const type of ['paste','drop'])form.addEventListener(type,e=>{
  if(!isIC(e.target))return;remember(e.target);
  const data=(type==='paste'?e.clipboardData:e.dataTransfer)?.getData('text/plain');
  if(data!=null&&/[^0-9]/.test(data))e.preventDefault()
 });
 form.addEventListener('input',e=>{
  if(!isIC(e.target))return;
  if(validPartial(e.target.value))lastIC.set(e.target,e.target.value);
  else e.target.value=lastIC.get(e.target)||'';
 });
 form.addEventListener('input',e=>{if(e.target.matches('[data-person] input[name$="-name"]')){e.target.closest('[data-person]').querySelector('.nw-person-name').textContent=e.target.value.trim()||'Enter details'}});
 let firstInvalid=false;
 form.addEventListener('invalid',e=>{if(firstInvalid)return;firstInvalid=true;const target=e.target;for(let d=target.parentElement;d&&d!==form;d=d.parentElement){if(d.tagName==='DETAILS')d.open=true;}setTimeout(()=>{firstInvalid=false;if(target.isConnected&&document.activeElement!==target)target.focus()},0);},true);
}
function collectParticipants(form,idx,l,p){return Array.from({length:l},(_,i)=>{const pre='part-'+idx+'-'+i,phone=phoneData(form,pre+'-phone');return {name:form.elements[pre+'-name'].value.trim(),...(p.icRequired?{ic:form.elements[pre+'-ic'].value}:{}),...(phone.number?{phoneCountry:phone.country,phoneNumber:phone.number}:{})}})}
function audioCard(p,date,compact=false){return `<div class="nw-audio-card ${compact?'compact':''}"><img src="assets/audio-system.webp" alt="Wireless guide audio receiver and earpiece" loading="lazy"><div><small>Optional · Recommended</small><strong>Wireless audio system</strong><span>RM10 / device per person</span>${compact?`<button type="button" class="nw-audio-action" data-audio-book="${p.id}" data-book-date="${esc(date)}">Add audio to cart</button>`:'<p>Hear your guide more clearly during the walk.</p>'}</div></div>`}
/* V57: native date inputs cannot disable arbitrary weekdays; use a compact
   calendar for schedule-restricted experiences, driven by NW.matchesDate. */
function restrictedBookingSchedule(p){return ['Weekly','Monthly','Specific date'].includes(NW.scheduleConfig(p||{}).type)}
function bookingMonthIndex(date){const [y,m]=date.split('-').map(Number);return y*12+m-1}
function bookingMonthStart(month){return new Date(Date.UTC(Math.floor(month/12),month%12,1,12))}
function bookingMonthDays(p,month){
 const first=bookingMonthStart(month),y=first.getUTCFullYear(),m=first.getUTCMonth(),count=new Date(Date.UTC(y,m+1,0,12)).getUTCDate();
 return {first,offset:(first.getUTCDay()+6)%7,days:Array.from({length:count},(_,i)=>{const date=new Date(Date.UTC(y,m,i+1,12)).toISOString().slice(0,10);return {date,day:i+1,enabled:NW.matchesDate(p||{},date)}})}
}
function bookingDateLabel(date,long=false){return new Intl.DateTimeFormat('en-MY',long?{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}:{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'))}
function initialBookingMonth(p,selected=''){
 const today=NW.today(),c=NW.scheduleConfig(p||{}),now=bookingMonthIndex(today);
 if(selected&&NW.matchesDate(p,selected))return bookingMonthIndex(selected);
 if(c.type==='Specific date'&&NW.matchesDate(p,c.date))return bookingMonthIndex(c.date);
 return c.type!=='Specific date'&&!bookingMonthDays(p,now).days.some(d=>d.enabled)&&bookingMonthDays(p,now+1).days.some(d=>d.enabled)?now+1:now;
}
let bookingDateIds=0;
function scheduleDateMarkup(p,date='',label='Preferred date *'){
 const selected=NW.matchesDate(p||{},date)?date:'',title=esc(label);
 if(!restrictedBookingSchedule(p))return `<label class="field">${title}<input type="date" name="date" min="${NW.today()}" value="${esc(selected)}" required></label>`;
 const id='nw-date-'+(++bookingDateIds);
 return `<div class="field nw-schedule-date" data-schedule-date><label id="${id}-label" for="${id}-trigger">${title}</label><input type="hidden" name="date" value="${esc(selected)}"><button type="button" class="nw-date-trigger" id="${id}-trigger" aria-labelledby="${id}-label ${id}-value" aria-expanded="false" aria-controls="${id}-panel"><span id="${id}-value" data-date-value>${selected?bookingDateLabel(selected):'Choose a date'}</span><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg></button><div class="nw-date-panel" id="${id}-panel" hidden></div><small class="nw-date-error" aria-live="polite" hidden></small></div>`;
}
function bookingMonthMarkup(p,month,selected=''){
 const {first,offset,days}=bookingMonthDays(p,month),now=bookingMonthIndex(NW.today()),fixed=NW.scheduleConfig(p||{}).type==='Specific date';
 const title=new Intl.DateTimeFormat('en-MY',{month:'long',year:'numeric',timeZone:'UTC'}).format(first);
 const arrow=direction=>`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${direction<0?'m15 6-6 6 6 6':'m9 6 6 6-6 6'}"/></svg>`;
 return `<div class="nw-date-header"><button type="button" class="nw-date-nav" data-date-shift="-1" aria-label="Previous month" ${fixed||month<=now?'disabled':''}>${arrow(-1)}</button><strong class="nw-date-month" tabindex="-1" aria-live="polite">${title}</strong><button type="button" class="nw-date-nav" data-date-shift="1" aria-label="Next month" ${fixed||month>=9999*12+11?'disabled':''}>${arrow(1)}</button></div><div class="nw-date-grid">${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day=>`<span class="nw-date-weekday" aria-hidden="true">${day}</span>`).join('')}${'<span aria-hidden="true"></span>'.repeat(offset)}${days.map(d=>`<button type="button" class="nw-date-day${d.date===selected?' is-selected':''}" data-book-date="${d.date}" aria-label="${bookingDateLabel(d.date,true)}" aria-pressed="${d.date===selected}" ${d.enabled?'':'disabled'}>${d.day}</button>`).join('')}</div>${days.some(d=>d.enabled)?'':'<p class="nw-date-empty">No scheduled dates this month.</p>'}`;
}
function bindScheduleDate(f,p){
 const dt=f.elements.date,host=f.querySelector('[data-schedule-date]');
 if(!host)return {validate(){dt.setCustomValidity(dt.value&&!NW.matchesDate(p||{},dt.value)?'Choose a valid future date.':'');return dt.reportValidity()}};
 const trigger=host.querySelector('.nw-date-trigger'),panel=host.querySelector('.nw-date-panel'),error=host.querySelector('.nw-date-error'),value=host.querySelector('[data-date-value]');
 let month=initialBookingMonth(p,dt.value);
 const render=()=>{panel.innerHTML=bookingMonthMarkup(p,month,dt.value)};
 const toggle=(open,focus=true)=>{trigger.setAttribute('aria-expanded',String(open));panel.hidden=!open;if(open){render();if(focus)(panel.querySelector('.is-selected:not(:disabled)')||panel.querySelector('.nw-date-day:not(:disabled)')||panel.querySelector('.nw-date-month'))?.focus()}else if(focus)trigger.focus()};
 const clearError=()=>{error.hidden=true;error.textContent='';trigger.removeAttribute('aria-invalid')};
 trigger.onclick=()=>toggle(panel.hidden);
 panel.onclick=e=>{const button=e.target.closest('button');if(!button||button.disabled)return;if(button.hasAttribute('data-date-shift')){const shift=Number(button.dataset.dateShift);month+=shift;render();(panel.querySelector(`[data-date-shift="${shift}"]:not(:disabled)`)||panel.querySelector('.nw-date-month'))?.focus();return}const date=button.dataset.bookDate;if(!date||!NW.matchesDate(p,date))return;dt.value=date;value.textContent=bookingDateLabel(date);clearError();toggle(false);dt.dispatchEvent(new Event('change',{bubbles:true}))};
 host.onkeydown=e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();e.stopPropagation();toggle(false)}};
 return {validate(){if(dt.value&&NW.matchesDate(p,dt.value)){clearError();return true}dt.value='';value.textContent='Choose a date';trigger.setAttribute('aria-invalid','true');error.textContent='Please choose an available date.';error.hidden=false;toggle(true);return false}};
}
function bookingDate(p){const date=params.get('date');return NW.dateValid(date)&&NW.matchesDate(p,date)?date:''}
function countsMarkup(p){const min=Math.max(1,+p.minimum||1),max=+p.capacity||500;return `<div class="nw-count-fields"><label class="field">Malaysian participants<input name="local" type="number" min="0" max="${max}" value="${min}" placeholder="0"></label><label class="field">Non-Malaysian participants<input name="foreign" type="number" min="0" max="${max}" value="0" placeholder="0"></label></div><p class="nw-participant-limits">Minimum ${min} · ${p.capacity?'Maximum '+p.capacity:'Maximum 500'} participants</p>`}
function openBooking(p,date='',withAudio=false){
 if(!p)return;const guided=NW.guid(p),request=flow(p)==='form',modal=$('#modal');modal.classList.remove('photo-modal');
 $('#modalbody').innerHTML=`<h3>${esc(p.name)}</h3><p class="nw-muted">${request?'Submit your booking request. Our team will contact you within 48 hours.':guided?'Reserve your place on the free guided walk. Audio equipment is optional.':'Select the date and participants for your experience.'}</p><form id="book">${scheduleDateMarkup(p,date||bookingDate(p))}${countsMarkup(p)}${guided?`<div class="nw-add-on">${audioCard(p,'')}<label class="field">Audio devices (optional)<input name="audio" type="number" min="0" max="1" value="${withAudio?1:0}" placeholder="0"></label><small>Choose up to one device per participant. Choose 0 to skip.</small><div class="nw-add-on-total">Audio total <strong id="audioTotal">RM0.00</strong></div><p class="nw-muted" id="availability">Checking availability when a date is selected.</p></div>`:''}${request?`<h4>Booking contact</h4>${contactFields()}<div id="formParticipants"></div><label class="nw-consent"><input type="checkbox" required> I agree to be contacted about this request and to provide participant information for booking purposes.</label>`:''}<button type="submit">${request?'Submit booking request':'Add to cart'}</button><p id="result" role="alert" class="nw-book-error"></p></form>`;
 const f=$('#book'),l=f.elements.local,foreign=f.elements.foreign,a=f.elements.audio,dt=f.elements.date,datePicker=bindScheduleDate(f,p);let availSeq=0;
 const validateCounts=()=>{const n=+l.value+ +foreign.value;let err='';if(l.validity.badInput||foreign.validity.badInput||!Number.isInteger(+l.value)||!Number.isInteger(+foreign.value)||+l.value<0||+foreign.value<0||n<Math.max(1,+p.minimum||1)||n>Math.min(500,+p.capacity||500))err='Please select a valid number of participants.';l.setCustomValidity(err);if(dt.type!=='hidden')dt.setCustomValidity(dt.value&&!NW.matchesDate(p,dt.value)?'Choose a date on which this walk is scheduled.':'');if(a){a.max=String(Math.max(0,n));a.setCustomValidity(+a.value>n?'One device per participant maximum.':'');$('#audioTotal').textContent='RM'+(+a.value*NW.audioPrice).toFixed(2)}return !err};
 const drawParticipants=()=>{if(!request)return;const host=$('#formParticipants');if(Number.isInteger(+l.value)&&Number.isInteger(+foreign.value)&&+l.value>=0&&+foreign.value>=0&&+l.value+ +foreign.value<=500){const group=host.querySelector('[data-part-group]'),draft=captureGroup(group);host.innerHTML='<h4>Participant details</h4>'+participantFields(p,0,+l.value,+foreign.value);restoreGroup(host.querySelector('[data-part-group]'),draft,f);}};
 async function availability(){if(!guided||!dt.value||!NW.matchesDate(p,dt.value))return;const seq=++availSeq;$('#availability').textContent='Checking available places…';try{const j=await api('availability',{id:p.id,date:dt.value});if(seq!==availSeq||!f.isConnected)return;$('#availability').textContent=j.remaining+' of 20 online places available';}catch(e){if(seq===availSeq&&f.isConnected)$('#availability').textContent='Availability will be checked at checkout.'}}
 [l,foreign].forEach(el=>{el.oninput=()=>{validateCounts();drawParticipants()};el.onchange=()=>{if(el.value===''&&!el.validity.badInput)el.value='0';validateCounts();drawParticipants()}});dt.onchange=()=>{validateCounts();availability()};if(a){a.oninput=validateCounts;a.onchange=()=>{if(a.value===''&&!a.validity.badInput)a.value='0';validateCounts()}}drawParticipants();bindPhones(f);bindParticipantForms(f);validateCounts();availability();
 f.onsubmit=async e=>{e.preventDefault();if(!validateCounts()||!datePicker.validate()||!f.reportValidity())return;const line={id:p.id,date:dt.value,local:+l.value,foreign:+foreign.value,audio:a?+a.value:0};if(!request&&NW.amount(p,line.local,line.foreign,line.audio)===null){$('#result').textContent='Please enquire with our team for this nationality rate.';return}
 if(!request){cart.push(line);storeCart();modal.close();location.href='?page=cart';return}
 const b=f.querySelector('[type=submit]');b.disabled=true;try{const j=await api('booking-request',{...contactData(f),lines:[{...line,participants:collectParticipants(f,0,line.local,p)}]});rememberBookings(j.references);$('#modalbody').innerHTML=`<div class="nw-request-success"><h3>Booking request received</h3><p>Thank you! Our team will contact you within 48 hours.</p><strong>${esc(j.references[0])}</strong><a class="pill" href="?page=lookup">View My Booking</a></div>`;}catch(e){$('#result').textContent=e.message;b.disabled=false}};
 if(!modal.open)modal.showModal();
}
function contactFields(){return `<div class="nw-fields"><label class="field">Full name *<input name="name" required maxlength="120" autocomplete="name"></label><label class="field">Email address *<input name="email" type="email" required maxlength="254" autocomplete="email"></label><div class="nw-wide">${phoneField()}</div><label class="field">Organisation (optional)<input name="organisation" maxlength="150"></label><label class="field nw-wide">Additional details (optional)<textarea name="notes" maxlength="2000" rows="3"></textarea></label></div>`}
function contactData(f){const d=Object.fromEntries(new FormData(f)),ph=phoneData(f);return {name:d.name,email:d.email,phoneCountry:ph.country,phoneNumber:ph.number,organisation:d.organisation||'',notes:d.notes||''}}
function checkoutParticipants(rows){return `<h3 class="nw-participants-heading">Participant details</h3><p class="nw-muted">Open an experience to manage its participants. Malaysian participants need individual details.</p>${rows.map(({x,p,i})=>participantFields(p,i,+x.local,+x.foreign,true,x)).join('')}`}
function whatsappMessage(f){const d=Object.fromEntries(new FormData(f)),ph=phoneData(f);return ['Hello NatureWalks, I would like to enquire about a booking.','Experience: '+d.experience,'Name: '+d.name,'Contact: '+ph.phone,'Preferred date: '+d.date,'Group size: '+d.group,'Details: '+(d.notes||'None')].join('\n')}
function bindWhatsapp(f,p){
 bindPhones(f);
 let datePicker;
 const changeExperience=()=>{const old=f.elements.date,value=old.value,chosen=p?.name===f.elements.experience.value?p:items.find(x=>x.name===f.elements.experience.value),host=old.closest('[data-schedule-date]')||old.closest('label');host.outerHTML=scheduleDateMarkup(chosen,value,'Preferred date');datePicker=bindScheduleDate(f,chosen)};
 f.elements.experience.addEventListener('change',changeExperience);changeExperience();
 f.onsubmit=e=>{e.preventDefault();if(datePicker.validate()&&f.reportValidity())location.href='https://wa.me/60164201189?text='+encodeURIComponent(whatsappMessage(f))}
}
document.addEventListener('click',e=>{const a=e.target.closest('.nw-floating-social a.wa:not(.nw-float-fb), .nw-footer-socials a[aria-label="WhatsApp"], .nw-wa-cta, [data-wa-enquiry]');if(a){e.preventDefault();openEnquiry(a.dataset.id?items.find(p=>p.id===+a.dataset.id):page==='detail'?items.find(p=>p.id===+params.get('id')):undefined,a.dataset.enquiryDate||params.get('date'));return}const b=e.target.closest('[data-audio-book]');if(b){e.preventDefault();openBooking(items.find(p=>p.id===+b.dataset.audioBook),b.dataset.bookDate,true)}});

document.addEventListener('toggle',e=>{const el=e.target;if(el.matches?.('details[data-part-phone]')&&el.open&&!el.querySelector('.nw-phone-field')){el.insertAdjacentHTML('beforeend',phoneField(el.dataset.partPhone,'Participant mobile',true));bindPhones(el.closest('form'))}},true);

/* V41 cart editor: participant information stays in the form, never in localStorage. */
function cartLimit(p,line,index,which,delta){
 const l=Number(line.local)+(which==='local'?delta:0),f=Number(line.foreign)+(which==='foreign'?delta:0),n=l+f;
 const min=Math.max(1,+p.minimum||1),max=Math.min(500,+p.capacity||500);
 if(l<0||f<0||!Number.isInteger(l)||!Number.isInteger(f)||n<min||n>max)return 'Choose between '+min+' and '+max+' participants.';
 if(NW.amount(p,l,f,Math.min(n,+line.audio||0))===null)return 'This nationality rate is available by enquiry only.';
 if(NW.guid(p)){const others=cart.reduce((sum,x,i)=>i!==index&&x.id===line.id&&x.date===line.date?sum+Number(x.local)+Number(x.foreign):sum,0);if(others+n>20)return 'Maximum 20 participants per guided-walk session.';}
 return '';
}
function syncCartSummary(){const rows=checkoutRows(),checking=page==='checkout';storeCart();$('#cartLines').innerHTML=cartLinesMarkup(rows,checking);const summary=document.querySelector('.nw-summary');if(summary){if(rows.length)summary.innerHTML=cartSummaryMarkup(rows,checking);else summary.remove();}}
function bindCartEditor(){
 const layout=$('#checkoutLayout'),form=$('#checkout'),host=$('#checkoutParticipants');if(!layout)return;
 if(form){bindPhones(form);bindParticipantForms(form);}
 layout.addEventListener('click',e=>{
  const remove=e.target.closest('[data-remove-booking]'),control=e.target.closest('[data-adjust],[data-person-delete],[data-audio-adjust]');if(!remove&&!control)return;if(form?.dataset.submitting)return;
  if(remove){const i=+remove.dataset.removeBooking;if(!cart[i])return;const drafts=host?[...host.querySelectorAll('[data-part-group]')].map(captureGroup):[];cart.splice(i,1);drafts.splice(i,1);
   if(!cart.length){form?.remove();syncCartSummary();return;}
   if(host){host.innerHTML=checkoutParticipants(checkoutRows());host.querySelectorAll('[data-part-group]').forEach((g,j)=>restoreGroup(g,drafts[j],form));}syncCartSummary();return;
  }
  const group=control.closest('[data-part-group]');if(!group||control.disabled)return;
  const i=+group.dataset.partGroup,line=cart[i],p=items.find(p=>p.id===line?.id);if(!p)return;
  if(control.hasAttribute('data-audio-adjust')){const draft=captureGroup(group);line.audio=Math.max(0,Math.min(+line.local+ +line.foreign,(+line.audio||0)+Number(control.dataset.audioAdjust)));group.outerHTML=participantFields(p,i,+line.local,+line.foreign,true,line);restoreGroup(host.querySelector('[data-part-group="'+i+'"]'),draft,form);syncCartSummary();return;}
  const specific=control.hasAttribute('data-person-delete'),kind=specific?'local':control.dataset.adjust,delta=specific?-1:+control.dataset.delta;
  const err=cartLimit(p,line,i,kind,delta);if(err){group.querySelector('.nw-group-feedback').textContent=err;return;}
  const draft=captureGroup(group);if(kind==='local'&&delta<0)draft.persons.splice(specific?+control.dataset.personDelete:draft.persons.length-1,1);
  line[kind]=Number(line[kind])+delta;const prevAudio=+line.audio||0;line.audio=Math.min(prevAudio,+line.local+ +line.foreign);
  group.outerHTML=participantFields(p,i,+line.local,+line.foreign,true,line);
  const next=host.querySelector('[data-part-group="'+i+'"]');draft.open=true;restoreGroup(next,draft,form);
  if(prevAudio>line.audio)next.querySelector('.nw-group-feedback').textContent='Audio devices adjusted to match the participant count.';
  syncCartSummary();
  const focus=next.querySelector(specific?'[data-adjust="local"][data-delta="1"]':'[data-adjust="'+kind+'"][data-delta="'+delta+'"]');if(focus&&!focus.disabled)focus.focus({preventScroll:true});
 });

}
