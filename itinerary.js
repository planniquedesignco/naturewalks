/* Shared itinerary formatter (V48): plain-text migration and structured plans. */
(function(g){
function parse(value){
 const groups=[];let group={day:null,heading:'',entries:[]},current=null;
 const clock='(?:(?:[01]?\\d|2[0-3])[:.][0-5]\\d(?:\\s*(?:a\\.?m\\.?|p\\.?m\\.?))?|(?:0?[1-9]|1[0-2])\\s*(?:a\\.?m\\.?|p\\.?m\\.?))';
 const timed=new RegExp('^('+clock+'(?:\\s*(?:[–—-]|to)\\s*'+clock+')?)(?:\\s*(?:[|:–—-])\\s*|\\s+|$)(.*)$','i');
 const dayHeading=/^(?:\p{Extended_Pictographic}\s*\uFE0F?\s*)?day\s+(\d{1,3})(?:\s*[:|–—-]\s*(.*))?\s*$/iu;
 const push=()=>{if(group.day!==null||group.entries.length)groups.push(group)};
 const activity=text=>{const match=text.match(/^(.+?)\s+[–—|-]\s+(.+)$/);return match?{title:match[1].trim(),description:match[2].trim()}:{title:text,description:''}};
 for(const raw of String(value??'').split(/\r\n?|\n/)){
  const line=raw.trim().replace(/^[•●▪–-]\s+/,'');
  if(!line||/^(?:[\s–—_-]{3,}|⸻+)$/.test(line))continue;
  const day=line.match(dayHeading);
  if(day){push();group={day:Number(day[1]),heading:(day[2]||'').trim(),entries:[]};current=null;continue}
  const time=line.match(timed);
  if(time){
   const item=activity(time[2].trim());current={time:time[1].trim(),title:item.title,description:item.description?[item.description]:[]};group.entries.push(current);continue
  }
  // Extra paragraphs and bullet points following a timed activity belong to that activity.
  if(current?.time){
   if(!current.title){const item=activity(line);current.title=item.title;if(item.description)current.description.push(item.description)}
   else current.description.push(raw.trim());
   continue
  }
  const item=activity(line);
  current={time:'',title:item.description?item.title:'',description:item.description?[item.description]:[line]};
  group.entries.push(current)
 }
 push();return groups
}

 const str=v=>typeof v==='string'?v.trim():'';
 function normalizeGroups(groups){
  if(!Array.isArray(groups))return null;
  const out=[];
  for(const group of groups){
   if(!group||!Array.isArray(group.entries)||!(group.day===null||Number.isInteger(group.day)&&group.day>0))return null;
   const entries=[];
   for(const item of group.entries){
    if(!item||typeof item!=='object'||!Array.isArray(item.description))return null;
    const time=str(item.time),title=str(item.title),description=item.description.map(str);
    while(description.length&&!description[0])description.shift();
    while(description.length&&!description.at(-1))description.pop();
    if(time||title||description.some(Boolean))entries.push({time,title,description});
   }
   const heading=str(group.heading);
   if(entries.length||heading)out.push({day:group.day,heading,entries});
  }
  return out;
 }
 function fromPackage(p){
  const candidate=p?.itineraryPlan;
  if(candidate?.version===1){const clean=normalizeGroups(candidate.groups);if(clean!==null&&(typeof p.itinerary!=='string'||p.itinerary===serialize(clean)))return clean}
  return parse(p?.itinerary||'');
 }
 function serialize(groups){
  return groups.map(group=>{
   const heading=group.day===null?'':'Day '+group.day+(group.heading?' – '+group.heading:'');
   const entries=group.entries.map(item=>{
    const description=item.description.filter(Boolean).join(item.time?'\n':' ');
    const text=[item.title,description].filter(Boolean).join(' – ');
    return [item.time,text].filter(Boolean).join(' | ');
   });
   return [heading,...entries].filter(Boolean).join('\n');
  }).filter(Boolean).join('\n\n');
 }
 g.NWItinerary={parse,normalizeGroups,fromPackage,serialize};
})(globalThis);
