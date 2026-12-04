// The relay client has no diary operation. The two stores have deliberately
// separate APIs: a family receiver can never query a patient's database remotely.
export const esc = (s='') => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function dayKey(date=new Date()) {
  return [String(date.getFullYear()).padStart(4,'0'),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
// A calendar key belongs to a day, not an instant in the viewer's time zone.
export function isDayKey(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith('0000')) return false;
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === day;
}
export function prettyDay(day) {
  if (!isDayKey(day)) return 'Date unavailable';
  const [year,month,date] = day.split('-');
  return `${date}/${month}/${year}`;
}
let dbPromise;
function db() {
  return dbPromise ??= new Promise((resolve,reject)=>{
    const r=indexedDB.open('safetrase-fm-demo',1);
    r.onupgradeneeded=()=>{ for(const name of ['diary','clips','settings']) r.result.createObjectStore(name); };
    r.onsuccess=()=>{r.result.onversionchange=()=>{r.result.close(); dbPromise=null;};resolve(r.result);};
    r.onerror=()=>{dbPromise=null;reject(new Error('Browser storage is unavailable. Try a normal browser window.'));};
  });
}
async function operation(store,mode,fn) {
  const d=await db();
  return new Promise((resolve,reject)=>{
    const t=d.transaction(store,mode),request=fn(t.objectStore(store));
    t.oncomplete=()=>resolve(request.result); t.onabort=t.onerror=()=>reject(new Error('Could not access device storage. Check browser storage and try again.'));
  });
}
export const get=(s,k)=>operation(s,'readonly',o=>o.get(k));
export const put=(s,k,v)=>operation(s,'readwrite',o=>o.put(v,k));
export const del=(s,k)=>operation(s,'readwrite',o=>o.delete(k));
export const all=s=>operation(s,'readonly',o=>o.getAll());
// A daily reminder needs dates, not a second in-memory copy of every voice note.
export async function diaryDates(){
  const d=await db();
  return new Promise((resolve,reject)=>{
    const tx=d.transaction('diary'),rows=[],cursor=tx.objectStore('diary').openCursor();
    cursor.onsuccess=()=>{const c=cursor.result;if(c){const {day,savedAt}=c.value;rows.push({day,savedAt});c.continue();}};
    tx.oncomplete=()=>resolve(rows);
    tx.onabort=tx.onerror=()=>reject(new Error('Diary dates are unavailable.'));
  });
}
export async function api(op,payload={}) {
  const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),op==='transcribe'?20000:8000);
  try {
    const r=await fetch('/api/fm',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({op,...payload}),signal:ctrl.signal});
    let data;try{data=await r.json();}catch {throw new Error('The family relay is unavailable. Your private diary still works.');}
    if(!r.ok)throw Object.assign(new Error(data.error||'The relay could not complete this request.'),{status:r.status});
    return data;
  } catch(e) {if(e.name==='AbortError')throw new Error('The connection timed out. You can retry.');throw e;}
  finally {clearTimeout(timeout);}
}
export async function previewApi(op,p={}) {
  if(op==='receipt'){await put('settings','previewReceipt',{day:p.day});return {ok:true};}
  if(op==='status'){
    const [receipt,rows]=await Promise.all([get('settings','previewReceipt'),all('clips')]);
    return {receipt:receipt||null,clips:rows.map(({day,id,caption})=>({day,id,caption}))};
  }
  if(op==='putClip'){
    const {day,caption,dataUrl}=p; await put('clips',day,{day,id:day,caption,dataUrl});return {ok:true,id:day};
  }
  if(op==='clip'){const v=await get('clips',p.id);if(!v)throw new Error('Voice postcard not found.');return v;}
  throw new Error('Not available in the same-device preview.');
}
export const newId=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('');
export const audioData=u=>typeof u==='string' && /^data:audio\/[a-z0-9.+-]+(?:;[a-z0-9.=" -]+)*;base64,[a-z0-9+/=\r\n]+$/i.test(u);
export function fileData(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Could not read the recording.'));reader.readAsDataURL(file);});}
export function doctorText(e) {
  return [`SafeTrase FM · Personal note`, prettyDay(e.day), e.carer?'Entered with a carer':'Entered by Sarah',
    e.breakfast && `Breakfast question: ${e.breakfast}`,e.mood && `Feeling: ${e.mood}`,
    e.note && `My words: ${e.note}`, (e.voice || e.breakfastVoice) && 'Audio is saved on this device and is not included in this copy.',
    !e.note&&!e.mood&&!e.voice&&!e.breakfast&&!e.breakfastVoice && 'Checked in without adding details.'
  ].filter(Boolean).join('\n');
}
