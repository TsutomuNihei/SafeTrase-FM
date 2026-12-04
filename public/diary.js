import {all,del,doctorText,esc,prettyDay,put} from './data.js';
import {recordings} from './episode.js';
export function mountDiary(root,ctx) {
 let live=true,opened=null,edit=false,review=false,confirm=false,shareText='',rows=[],error='',busy=false,loading=true;
 const find=id=>root.querySelector('#'+id);
 function render(){
   if(!live)return;
   const entry=rows.find(x=>x.id===opened);
   let body;
   if(loading)body='<p>Opening this device’s diary…</p>';
   else if(entry){
     body=`<button class="btn" id="back">← All entries</button><section class="box"><p class="eyebrow">${esc(prettyDay(entry.day))} / ${entry.carer?'Carer assisted':'Sarah’s entry'}</p><h2>${review?'Review the doctor copy':edit?'Edit your words':'Your check-in'}</h2>`;
     if(review)body+=`<p>This is the entire text that will leave your diary. You can remove anything. Recordings are never attached. No doctor is contacted automatically.</p>
        <label class="formlabel" for="copy">Text to export or share</label><textarea id="copy" rows="8">${esc(shareText)}</textarea>
        <div class="actions"><button id="download" class="btn primary">Download this text</button>${navigator.share?'<button id="share" class="btn">Choose who to share with</button>':''}<button id="cancel" class="btn">Cancel</button></div>`;
     else if(edit)body+=`<label class="formlabel" for="entrynote">My words</label><textarea id="entrynote" maxlength="1600">${esc(entry.note)}</textarea><div class="actions"><button class="btn primary" id="save">Save changes</button><button class="btn" id="cancel">Cancel</button></div>`;
     else body+=`<div class="note review-text">${esc(doctorText(entry))}</div>${recordings(entry)}
       <div class="actions"><button class="btn primary" id="doctor">Review doctor copy</button><button class="btn" id="edit">Edit my words</button><button class="btn" id="receipt">Receipt options</button></div>
       <details ${confirm?'open':''}><summary>Remove this entry</summary><p>Delete the note and its recordings from this device? Already shared copies and receipts are unaffected.</p><button class="btn warn" id="delete">Delete this entry</button></details>`;
     body+='</section>';
   }else if(!rows.length)body=`<section class="box"><p class="eyebrow">On this device</p><h2>A place for your own words.</h2><p>No entries yet. You can keep a note without sending a family receipt.</p><button class="btn primary" id="new">Start a private check-in</button></section>`;
   else body=`<section class="box"><p class="eyebrow">${rows.length} ${rows.length===1?'entry':'entries'} / Newest first</p>${rows.map((e,i)=>`<article class="diary-row"><h3>${esc(prettyDay(e.day))}</h3><p>${esc(e.note||e.mood||(e.voice?'Voice note':'Checked in without a written note'))}</p><button class="btn" data-i="${i}">Open entry <span class="sr">${i+1}</span> →</button></article>`).join('')}</section>`;
   root.innerHTML=`<div class="measure"><div class="page-top"><p class="eyebrow">Private / Sarah’s device</p><h1>My diary.</h1><p class="lead">For the things you might want to bring up with your doctor. Family cannot open this diary from their link.</p></div>${body}<p class="feedback" role="status">${esc(error)}</p><p class="small">Stored in this browser, not in an account. Someone using this unlocked browser can read it. Clearing site data removes it.</p></div>`;
   root.querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>{opened=rows[b.dataset.i].id;render();});
   const on=(id,fn)=>{if(find(id))find(id).onclick=fn;};
   on('new',()=>ctx.go('episode',{start:4}));on('back',()=>{opened=null;edit=review=confirm=false;error='';render();});
   on('doctor',()=>{shareText=doctorText(entry);review=true;error='';render();});
   on('edit',()=>{edit=true;render();});on('cancel',()=>{edit=review=false;error='';render();});
   on('save',async()=>{if(busy)return;busy=true;const updated={...entry,note:find('entrynote').value.trim()};
     try{await put('diary',entry.id,updated);rows[rows.indexOf(entry)]=updated;edit=false;error='Changes saved on this device.';}
     catch(e){error=e.message;}finally{busy=false;render();}});
   on('delete',async()=>{if(busy)return;busy=true;
     try{await del('diary',entry.id);rows=rows.filter(x=>x.id!==opened);opened=null;error='Entry removed from this device.';}
     catch(e){error=e.message;}finally{busy=false;render();}});
   on('receipt',()=>ctx.go('episode',{saved:entry,start:4}));
   if(find('copy'))find('copy').oninput=e=>{shareText=e.target.value;find('download').disabled=!shareText.trim();if(find('share'))find('share').disabled=!shareText.trim();};
   on('download',()=>{if(!shareText.trim())return;const u=URL.createObjectURL(new Blob([shareText],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download=`my-note-${entry.day}.txt`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),15000);ctx.notify('Doctor copy downloaded. No one was contacted.');});
   on('share',async()=>{try{await navigator.share({text:shareText});}catch(e){if(e.name!=='AbortError')ctx.notify('Sharing is unavailable. Download the text instead.');}});
 }
 render();all('diary').then(r=>{rows=r.sort((a,b)=>b.savedAt.localeCompare(a.savedAt));}).catch(e=>{error=e.message;}).finally(()=>{loading=false;render();});
 return ()=>{live=false;};
}
