import {api,audioData,dayKey,doctorText,esc,fileData,newId,prettyDay,previewApi,put} from './data.js';
export const chapters=[
 ['intro','Station hello'],['places','Around your places'],['mum','A voice from home'],['breakfast','Mum’s question'],
 ['checkin','Your private check-in'],['breathe','A moment to breathe'],['listener','Listener postcard'],['signoff','The closing track']
];
const moods=['Tired','Doing okay','Uncomfortable','Mixed day'];
const btn=(id,label,style='')=>`<button id="${id}" class="btn ${style}" type="button">${label}</button>`;
const audioReview=(u,label)=>audioData(u)?`<div class="audio-block"><b>${label}</b><audio controls preload="metadata" src="${esc(u)}" aria-label="${label}"></audio></div>`:'';
export const recordings=e=>audioReview(e.breakfastVoice,'Breakfast voice answer')+audioReview(e.voice,'Private voice note');
export function blankDraft(){return {id:newId(),day:dayKey(),breakfast:'',mood:'',note:'',carer:false,voice:'',breakfastVoice:''};}

// Each mounted show owns its media. Navigation invalidates pending microphone
// requests, playback callbacks and asynchronous writes to the UI.
export function mountEpisode(root,ctx,{start=0,voiceTurns=false,saved=null}={}) {
 const d=ctx.draft,player=ctx.player;
 let pos=start,phase=saved?'saved':'track',live=true,serial=0,mic=null,timer=null,auto=voiceTurns,busy=false,message='',playing=false,custom=null,clipSettled=false;
 let savedEntry=saved,sent=false,sendMode='',requested=false,lastScreen='';
 const clipPromise=ctx.todayClip().then(c=>{custom=c;clipSettled=true;},()=>{clipSettled=true;});
 const el=id=>root.querySelector('#'+id);
 const listen=(id,event,fn)=>el(id)?.addEventListener(event,fn);
 function status(s){message=s;if(el('feedback'))el('feedback').textContent=s;}
 function stopMic(discard=true){
   clearTimeout(timer);
   if(mic){const m=mic;mic=null;if(discard)m.rec.onstop=null;if(m.rec.state!=='inactive')m.rec.stop();m.stream.getTracks().forEach(t=>t.stop());}
 }
 function silence(){player.onended=player.onerror=player.onplaying=player.onpause=null;player.pause();playing=false;}
 function visibility(){
   if(document.hidden&&(mic||requested)){
     auto=false;serial++;stopMic();busy=false;requested=false;
     message='Microphone stopped when the page was hidden. Record again or use the buttons.';render();
   }
 }
 document.addEventListener('visibilitychange',visibility);
 function exit(){live=false;serial++;stopMic();silence();document.removeEventListener('visibilitychange',visibility);}
 function setTrack(i){
   serial++;stopMic();silence();busy=false;message='';pos=i;phase='track';
   if(pos>=chapters.length){phase='end';render();return;}
   render();
   if(pos===2&&!clipSettled){
     const v=serial;status('Tuning in to today’s voice postcard…');
     // Never let an unavailable relay stall the show for more than 1.2 s.
     let expiry;
     Promise.race([clipPromise,new Promise(r=>{expiry=setTimeout(r,1200);})]).then(()=>{
       clearTimeout(expiry);if(live&&v===serial){if(!custom)status('Playing the bundled sample postcard.');render();playCurrent();}
     });
   }else playCurrent();
 }
 function showQuestion(){
   serial++;silence();message='';phase=pos===3?'breakfast':'checkin';render();
   if(auto)void record(pos===3?'breakfastVoice':'voice',true);
 }
 function advance(){if(pos===3||pos===4)showQuestion();else setTrack(pos+1);}
 function playCurrent(){
   const v=serial,key=chapters[pos][0];
   const src=key==='mum'&&audioData(custom?.dataUrl)?custom.dataUrl:`/audio/${key}.wav`;
   if(player.src===new URL(src,location.href).href&&!player.error)player.currentTime=0;
   else player.src=src;
   player.onended=()=>{if(live&&v===serial)advance();};
   player.onerror=()=>{if(live&&v===serial){playing=false;status('Audio could not play. Read the caption and continue below.');updatePlay();}};
   player.onplaying=()=>{if(live&&v===serial){playing=true;updatePlay();}};
   player.onpause=()=>{if(live&&v===serial){playing=false;updatePlay();}};
   player.play().catch(()=>{if(live&&v===serial){status('Press Play to hear this segment, or continue with captions.');updatePlay();}});
 }
 function updatePlay(){const b=el('play');if(b)b.textContent=playing?'Ⅱ  Pause':'▶  Play';}
 async function record(field,automatic=false){
   if(busy||mic)return;
   if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){
     auto=false;status('Microphone recording needs HTTPS or localhost and a supported browser. Use the buttons, type, or let a carer help.');return;
   }
   busy=true;silence();const v=++serial;requested=true;render();status('Allow microphone access to record this answer.');
   let stream;
   try {
     stream=await navigator.mediaDevices.getUserMedia({audio:true});
     if(!live||serial!==v){stream.getTracks().forEach(t=>t.stop());return;}
     const type=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(x=>MediaRecorder.isTypeSupported(x));
     const rec=new MediaRecorder(stream,{...(type?{mimeType:type}:{}),audioBitsPerSecond:32000});
     const chunks=[];rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
     rec.onstop=async()=>{
       clearTimeout(timer);stream.getTracks().forEach(t=>t.stop());mic=null;
       if(!live||serial!==v)return;
       try{
         const blob=new Blob(chunks,{type:rec.mimeType||'audio/webm'});
         if(!blob.size||blob.size>700*1024)throw new Error('Empty or oversized recording. Please try a shorter answer.');
         const u=await fileData(blob);if(!live||serial!==v)return;
         d[field]=u;busy=false;message='Recording ready to review.';
         if(automatic&&field==='breakfastVoice'){d.breakfast='';setTrack(4);}
         else if(automatic){phase='review';render();}
         else render();
       }catch(e){if(live&&serial===v){auto=false;busy=false;message=e.message;render();}}
     };
     mic={rec,stream};requested=false;busy=false;rec.start();
     const seconds=field==='breakfastVoice'?7:20;
     message=`Recording privately · stops after ${seconds} seconds.`;
     render();timer=setTimeout(()=>{if(rec.state==='recording')rec.stop();},seconds*1000);
   }catch(e){
     stream?.getTracks().forEach(t=>t.stop());if(!live||serial!==v)return;
     auto=false;busy=false;requested=false;message=e.name==='NotAllowedError'?'Microphone permission was not granted. Tap an answer or type instead.':'Microphone unavailable. Tap an answer or type instead.';render();
   }
 }
 function recorder(field) {
   if(mic)return btn('stop','■  Finish recording','primary');
   return audioReview(d[field],'Listen to your answer')+btn('rec',d[field]?'Record again':'●  Record an answer')+
    (d[field]?btn('remove','Remove recording'):'')+(requested?btn('cancelmic','Cancel microphone request'):'')+
    `<details><summary>Use an audio file instead</summary><label class="formlabel" for="answerfile">Choose a short voice memo (up to 700 KiB)</label><input id="answerfile" type="file" accept="audio/*,.m4a,.mp3,.wav,.webm,.ogg"><p class="caption">Useful on a phone without browser microphone access. This file stays in your draft until you save it.</p></details>`;
 }
 function connectRecorder(field){
   listen('rec','click',()=>record(field));listen('stop','click',()=>{if(mic?.rec.state==='recording')mic.rec.stop();});
   listen('remove','click',()=>{d[field]='';message='Recording removed.';render();});
   listen('answerfile','change',async e=>{
     const f=e.target.files[0];if(!f)return;
     if(!f.size||f.size>700*1024){status('Choose a non-empty audio file under 700 KiB.');return;}
     const v=++serial;busy=true;render();
     try{
       const ext=f.name.split('.').pop().toLowerCase(),mime=f.type.startsWith('audio/')?f.type:({m4a:'audio/mp4',mp3:'audio/mpeg',wav:'audio/wav',webm:'audio/webm',ogg:'audio/ogg'})[ext];
       if(!mime)throw new Error('Please choose an audio voice memo.');
       const u=await fileData(f.slice(0,f.size,mime));if(!audioData(u))throw new Error('Unsupported audio file.');
       if(live&&serial===v){d[field]=u;message='Voice memo added. Play it back before saving.';}
     }catch(err){message=err.message;}finally{if(live&&serial===v){busy=false;render();}}
   });
   listen('cancelmic','click',()=>{serial++;auto=false;busy=false;requested=false;message='Microphone request cancelled.';render();});
 }
 const locked=()=>busy||!!mic;
 function render(){
   if(!live)return;
   const i=Math.min(pos,7),[key,title]=chapters[i];let inner='';
   if(phase==='track'){
     const caption=key==='mum'&&custom?custom.caption:ctx.tracks[key]?.text;
     inner=`<h1>${esc(title)}</h1><div class="player-band"><div class="radio-art"><img alt="" src="/edition.svg"><div><p class="eyebrow">On the air · SafeTrase FM</p><p>${key==='mum'?(custom?'Scheduled family recording':'Sample family voice · synthetic'):key==='places'?'Fictional place bulletin':'The Morning Edition'}</p></div></div></div>
     <p class="formlabel">${key==='mum'&&custom?'Family caption':'On-air caption'}</p><p>${esc(caption||'Read along with the station, or skip this segment.')}</p>
     <div class="actions">${btn('play',playing?'Ⅱ  Pause':'▶  Play','primary')}${btn('next',pos===3||pos===4?'Answer now':'Next segment →')}</div>`;
   }else if(phase==='breakfast'){
     inner=`<h1>Did you manage some breakfast?</h1><p class="lead">Mum asks. Only your private diary keeps the answer.</p>
       <div class="actions">${['Yes','No','Skip'].map((s,i)=>btn('choice'+i,s,i===0?'primary':'')).join('')}</div>
       <div class="actions">${recorder('breakfastVoice')}</div>${d.breakfastVoice?btn('use','Use voice answer →','primary'):''}`;
   }else if(phase==='checkin'){
     inner=`<h1>How are you feeling?</h1><p class="lead">Your words are for you. Choose a feeling, speak, write, or leave this blank.</p>
       <div class="actions">${moods.map((s,i)=>`<button class="option" data-mood="${i}" aria-pressed="${s===d.mood}">${s}</button>`).join('')}</div>
       <label class="formlabel" for="words">Anything you’d like to remember?</label><textarea id="words" maxlength="1600" placeholder="For example: Tired. My throat still hurts.">${esc(d.note)}</textarea>
       <div class="actions">${recorder('voice')}</div>
       ${d.voice&&ctx.caps.transcription?`<details><summary>Optional: turn my voice into editable text</summary><p>This sends just this recording to Groq for transcription. Check the words before saving. Your written diary is not sent.</p>${btn('transcribe','Send recording to Groq')}</details>`:''}
       <label class="check"><input type="checkbox" id="carer" ${d.carer?'checked':''}> A carer is entering this with Sarah</label>
       <div class="actions">${btn('review','Review check-in →','primary')}</div>`;
   }else if(phase==='review'){
     inner=`<h1>Does this sound right?</h1><p class="lead">Nothing has been shared. You can change your words before saving.</p>
       <div class="note review-text">${esc(doctorText(d))}</div>${recordings(d)}
       <div class="actions">${btn('save','Save privately','primary')}${btn('edit','Edit check-in')}${btn('editBreakfast','Edit breakfast answer')}</div>`;
   }else if(phase==='saved'){
     const real=!!ctx.session;
     inner=`<h1>Checked in, Sarah.</h1><p class="lead">Your diary entry is saved on this browser. It has not been sent to Mum or a doctor.</p>
      <div class="note"><b>${sent?(sendMode==='live'?'Receipt sent to the family receiver.':'Receipt saved in the same-device preview.'):'Mum’s receipt would say:'}</b><p>“Sarah checked in ✓” · ${esc(prettyDay(savedEntry.day))}</p><small>No breakfast answer, feeling, note or recording.</small></div>
      ${!real&&!sent?'<p class="caption">No phone paired. Try the receipt on this screen, or pair a phone in Family.</p>':''}
      <div class="actions">${sent?'':btn('send',real?'Send Mum just the receipt':'Try a preview receipt','primary')}${btn('continue','Continue the show →')}${btn('diary','Open private diary')}</div>`;
   }else inner=`<h1>Until next time.</h1><p class="lead">Be informed. Not alarmed. Not alone.</p><div class="actions">${btn('home','Back to the station','primary')}${btn('diary','Open private diary')}</div>`;
   root.innerHTML=`<div class="measure"><div class="page-top"><div class="step-head"><p class="eyebrow">FM / ${phase==='end'?'Sign-off':'The Morning Edition'}</p><span class="badge">${String(i+1).padStart(2,'0')} / 08</span></div><div class="bars" aria-hidden="true">${chapters.map((_,j)=>`<i class="${j<=i?'done':''}"></i>`).join('')}</div></div>
     <section class="box">${inner}<p id="feedback" aria-live="polite" class="feedback">${esc(message)}</p></section></div>`;
   if(phase==='track'){
     listen('play','click',()=>{if(playing)player.pause();else if(!player.src||player.error)playCurrent();else player.play().catch(()=>status('Use the caption and Next segment if audio is unavailable.'));});listen('next','click',advance);
   }else if(phase==='breakfast'){
     ['Yes','No',''].forEach((s,i)=>listen('choice'+i,'click',()=>{if(locked())return;d.breakfast=s;d.breakfastVoice='';setTrack(4);}));
     connectRecorder('breakfastVoice');listen('use','click',()=>{if(!locked()){d.breakfast='';setTrack(4);}});
   }else if(phase==='checkin'){
     root.querySelectorAll('[data-mood]').forEach(b=>b.onclick=()=>{d.mood=d.mood===moods[b.dataset.mood]?'':moods[b.dataset.mood];root.querySelectorAll('[data-mood]').forEach(x=>x.setAttribute('aria-pressed',String(moods[x.dataset.mood]===d.mood)));});
     listen('words','input',e=>d.note=e.target.value);listen('carer','change',e=>d.carer=e.target.checked);
     connectRecorder('voice');listen('review','click',()=>{if(!locked()){auto=false;phase='review';message='';render();}});
     listen('transcribe','click',async()=>{if(locked())return;const v=serial,old=d.note;busy=true;render();status('Transcribing your recording…');
       try{const session=await ctx.ensureSession();const r=await api('transcribe',{token:session.patientToken,dataUrl:d.voice});if(live&&serial===v){d.note=[old,r.text].filter(Boolean).join('\n').slice(0,1600);message='Transcript added. Please check the words.';}}
       catch(e){message=e.message;}finally{if(live&&serial===v){busy=false;render();}}
     });
   }else if(phase==='review'){
     listen('edit','click',()=>{phase='checkin';render();});
     listen('editBreakfast','click',()=>{auto=false;pos=3;phase='breakfast';render();});
     listen('save','click',async()=>{if(busy)return;busy=true;render();
       const entry={...d,note:d.note.trim(),savedAt:new Date().toISOString()};
       try{await put('diary',entry.id,entry);ctx.didSave(entry);savedEntry=entry;if(live){phase='saved';message='';}}
       catch(e){message=e.message;}finally{busy=false;render();}
     });
   }else if(phase==='saved'){
     listen('send','click',async()=>{if(busy)return;busy=true;render();const session=ctx.session;sendMode=session?'live':'preview';
       try{await (session?api:previewApi)('receipt',{...(session?{token:session.patientToken}:{}),day:savedEntry.day});sent=true;message='';}
       catch(e){message=`Receipt not confirmed. Your diary is saved. ${e.message}`;}finally{busy=false;render();}
     });listen('continue','click',()=>setTrack(5));
   }
   listen('diary','click',()=>ctx.go('diary'));listen('home','click',()=>ctx.go('home'));
   if(locked())root.querySelectorAll('button:not(#stop):not(#cancelmic),textarea,input').forEach(b=>b.disabled=true);
   const screen=`${phase}:${pos}`;if(lastScreen!==screen){
     const title=root.querySelector('h1');title.tabIndex=-1;title.focus({preventScroll:true});lastScreen=screen;
   }
 }
 if(saved)render();else if(start===4&&!auto){pos=4;showQuestion();}else setTrack(start);
 return exit;
}
