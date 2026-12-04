import {api,audioData,dayKey,del,esc,get,prettyDay,previewApi,put} from './data.js';
import {blankDraft,mountEpisode} from './episode.js';
import {mountDiary} from './diary.js';
import {mountFamily} from './family.js';
import {mountCare,mountDue} from './care.js';
import {mountSound} from './sound.js';
import {showWelcome} from './welcome.js';
import {familyCallbackView,mountCallback} from './callback.js';

const root=document.querySelector('#main'), nav=document.querySelector('#nav'), toast=document.querySelector('#toast');
let page='',cleanup=()=>{},generation=0,toastTimer,creating=null;
function notify(s){clearTimeout(toastTimer);toast.textContent=s;toastTimer=setTimeout(()=>toast.textContent='',4000);}
const receiver=new URLSearchParams(location.hash.slice(1)).get('family');
const familyView=receiver!==null;
const ctx={
  go,notify,tracks:{},caps:{pairing:false,transcription:false},session:null,player:new Audio(),draft:blankDraft(),
  didSave(){ctx.draft=blankDraft();},
  ensureSession(){if(ctx.session)return Promise.resolve(ctx.session);
    return creating??=(async()=>{
      const session=await api('create');
      try{await put('settings','pair',session);}catch(e){await api('revoke',{token:session.patientToken}).catch(()=>{});throw e;}
      ctx.session=session;return session;
    })().finally(()=>creating=null);
  },
  async todayClip(){
    await sessionReady;
    const now=dayKey(),s=ctx.session;
    if(!s){const c=await get('clips',now);return audioData(c?.dataUrl)?c:null;}
    const {clips}=await api('status',{token:s.patientToken});const clip=clips.find(c=>c.day===now);
    const c=clip&&await api('clip',{token:s.patientToken,id:clip.id});return audioData(c?.dataUrl)?c:null;
  }
};
if(!familyView){ctx.player.preload='auto';ctx.player.src='/audio/intro.wav';}
mountSound(document.querySelector('#sound'),familyView?null:ctx.player,familyView?'family':'station');
const sessionReady=familyView?Promise.resolve():get('settings','pair').then(s=>ctx.session=s||null).catch(e=>notify(e.message));
const capReady=api('capabilities').then(c=>Object.assign(ctx.caps,c)).catch(()=>{});
ctx.tracksReady=familyView?Promise.resolve():fetch('/audio/tracks.json').then(r=>r.json()).then(t=>ctx.tracks=t).catch(()=>{});
const tags=[['home','On air'],['pair','Family'],['diary','Diary'],['settings','Settings']];
function go(next,options={}){
  if(familyView)next='receiver';
  cleanup();cleanup=()=>{};page=next;const v=++generation;
  nav.innerHTML=familyView||next==='preview'?'<span class="badge">Family station</span>':tags.map(([p,s])=>`<button data-page="${p}" ${p===next||p==='home'&&next==='episode'?'aria-current="page"':''}>${s}</button>`).join('');
  nav.querySelectorAll('button').forEach(b=>b.onclick=()=>go(b.dataset.page));
  root.replaceChildren();if(v>1){window.scrollTo(0,0);root.focus({preventScroll:true});}
  if(next==='home')cleanup=home();
  if(next==='episode')cleanup=mountEpisode(root,ctx,options);
  if(next==='diary')cleanup=mountDiary(root,ctx);
  if(next==='settings'){
    const privatePlan=document.createElement('div'),sharedReminder=document.createElement('div');
    root.append(privatePlan,sharedReminder);
    const stopCare=mountCare(privatePlan,{notify,showGuide:()=>showWelcome()});
    const stopReminder=mountCallback(sharedReminder,ctx,sessionReady);
    cleanup=()=>{stopCare();stopReminder();};
  }
  if(next==='pair')void pairing(v);
  if(next==='receiver'||next==='preview'){
    const real=next==='receiver'||!!ctx.session;
    if(next==='preview'){
      const b=document.createElement('button');b.className='btn';b.style.marginTop='18px';b.textContent='← Back to Sarah’s station';b.onclick=()=>go('pair');root.append(b);
    }
    const reminder=document.createElement('aside'),host=document.createElement('div');root.append(reminder,host);
    const updateCallback=familyCallbackView(reminder);
    const roomApi=async(op,payload)=>{
      try{const res=await (real?api:previewApi)(op,payload);if(op==='status'&&v===generation)updateCallback(res.callback);return res;}
      catch(e){if(op==='status'&&v===generation)updateCallback(null);throw e;}
    };
    cleanup=mountFamily(host,{token:familyView?receiver:ctx.session?.familyToken||'preview',api:roomApi,local:!real,notify});
  }
}
function home(){
  const date=dayKey();
  root.innerHTML=`<div class="dateline"><p class="eyebrow"><span class="line"></span> Sarah’s station</p><time datetime="${date}">${esc(prettyDay(date))}</time></div>
  <div id="care-due"></div>
  <section class="hero"><div class="hero-copy"><span class="badge"><span class="dot"></span> Today’s broadcast</span>
    <h1>The Morning <br><em>Edition.</em></h1><p>Morning, Sarah. A voice from home and a moment for you.</p>
    <div class="actions"><button id="listen" class="btn primary"><span class="listen-icon" aria-hidden="true">▶</span> Play my show</button><button class="btn" id="quick">Just check in</button></div>
    <span class="caption">Short show · Captions included</span></div>
    <figure class="cover"><img src="/edition.svg" width="600" height="490" alt="Station artwork: ripe lemons on a branch above sunlit hills"></figure></section>
  <div class="home-grid"><section><h2>On air today.</h2>
    ${['Your places bulletin','A message from home','Your private check-in','A breath and a tune'].map((t,i)=>`<div class="item"><span class="number">0${i+1}</span><strong>${t}</strong></div>`).join('')}
  </section><aside class="postcard"><p class="eyebrow">Mum’s sample postcard</p><blockquote>“The lemon tree’s gone mad. I’m saving you a bag.”</blockquote><button id="family" class="btn">Open family studio →</button></aside></div>
  <details class="box"><summary><strong>Listening options &amp; accessibility</strong></summary><p>Speak after each prompt: 7 seconds for breakfast, 20 for your note. Both recordings stay here. Prefer to tap or type? Skip straight to your note.</p>
  <div class="actions"><button id="handsfree" class="btn primary">Play with timed voice answers</button><button id="written" class="btn">Go straight to my note</button></div><p class="feedback" role="status" id="micInfo"></p></details>`;
  root.querySelector('#listen').onclick=()=>go('episode');
  root.querySelector('#written').onclick=()=>go('episode',{start:4});
  root.querySelector('#family').onclick=()=>go('pair');
  root.querySelector('#quick').onclick=async e=>{
    const b=e.currentTarget;b.disabled=true;const entry={...blankDraft(),savedAt:new Date().toISOString()};
    try{await put('diary',entry.id,entry);if(page==='home')go('episode',{start:4,saved:entry});}
    catch(err){notify(err.message);b.disabled=false;}
  };
  root.querySelector('#handsfree').onclick=async e=>{
    const feedback=root.querySelector('#micInfo'),b=e.currentTarget;
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){feedback.textContent='Voice recording needs HTTPS or localhost. You can still tap or type.';return;}
    b.disabled=true;feedback.textContent='Allow microphone access for the two timed answers.';
    try{const stream=await navigator.mediaDevices.getUserMedia({audio:true});stream.getTracks().forEach(t=>t.stop());if(page==='home'&&b.isConnected)go('episode',{voiceTurns:true});}
    catch{feedback.textContent='Microphone not available. Play the regular show and use buttons or type.';b.disabled=false;}
  };
  return mountDue(root.querySelector('#care-due'),()=>go('settings'));
}
async function pairing(v){
  const alive=()=>generation===v;
  root.innerHTML='<div class="page-top"><p class="eyebrow">Trusted circle</p><h1>Family studio.</h1><p>Checking this station’s connection…</p></div>';
  await Promise.all([sessionReady,capReady]);if(!alive())return;
  let base=location.origin;
  const loopback=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
  if(loopback){try{const r=await fetch('/api/lan',{signal:AbortSignal.timeout(1500)});if(r.ok){const {origin}=await r.json();if(origin)base=origin;}}catch{}}
  if(!alive())return;
  let pairNote='';
  if(ctx.session&&ctx.caps.pairing){
    try {await api('status',{token:ctx.session.patientToken});}
    catch(e){if(e.status===401){await del('settings','pair');ctx.session=null;pairNote='The previous invitation expired or the local relay restarted. Create a fresh invitation below.';}
      else pairNote=`Could not confirm the receiver is online. ${e.message}`;}
  }
  function draw(error=''){
    if(!alive())return;
    const s=ctx.session;const url=s?`${base}/#family=${encodeURIComponent(s.familyToken)}`:'';
    root.innerHTML=`<div class="page-top"><p class="eyebrow">Sarah’s station</p><h1>Family studio.</h1><p class="lead">Invite your people to leave a voice message.</p></div>
     <div class="duo"><section class="box"><p class="eyebrow">Two phones</p><h2>${s?'Invite a family member.':'Add your family.'}</h2>
     ${s?`<p>Scan or share this link. Everyone invited shares one family room: voice postcards and receipts, never your diary.</p>
       <div id="qr"></div><label class="formlabel" for="link">Family link</label><input id="link" readonly type="text" value="${esc(url)}"><div class="actions"><button id="copy" class="btn primary">Copy family link</button>${navigator.share?'<button id="sharelink" class="btn">Share link</button>':''}</div>
       ${base.startsWith('http:')?'<p class="caption">Same Wi-Fi: upload a voice memo. Live recording needs HTTPS.</p>':''}
       ${loopback&&base===location.origin?'<p class="warn">This localhost link only opens on this PC. Replace “localhost” with this PC’s Wi-Fi IPv4 address before opening on a phone.</p>':''}
       <details><summary>Disconnect family</summary><p>Disconnects everyone and deletes shared postcards and receipts. Your diary stays.</p><button id="revoke" class="btn warn">Revoke family link</button></details>`:
       `<p>${ctx.caps.pairing?'Create one private link for your trusted family members.':'Two-phone sharing is offline. Try the preview on this device.'}</p>${ctx.caps.pairing?'<button id="create" class="btn primary">Create family invitation</button>':''}`}
       <p id="pairError" class="feedback" role="status">${esc(error)}</p></section>
       <section class="postcard"><p class="eyebrow">One screen</p><h2>See Mum’s view.</h2><p>${s?'Open your shared family room on this screen.':'Try both roles here. No second phone needed.'}</p><button id="preview" class="btn">Open ${s?'paired family view':'same-device preview'} →</button></section></div>`;
    const on=(id,fn)=>root.querySelector('#'+id)?.addEventListener('click',fn);
    if(url&&window.qrcode){const qr=window.qrcode(0,'M');qr.addData(url);qr.make();const img=new Image();img.className='qr';img.alt='QR code for Mum’s private family invitation';img.src=qr.createDataURL(5,20);root.querySelector('#qr').append(img);}
    on('preview',()=>go('preview'));
    on('create',async e=>{e.currentTarget.disabled=true;try{await ctx.ensureSession();draw();}catch(err){draw(err.message);}});
    on('copy',async()=>{try{await navigator.clipboard.writeText(url);notify('Family link copied.');}catch{const input=root.querySelector('#link');input.focus();input.select();notify('Link selected. Copy it using your browser.');}});
    on('sharelink',async()=>{try{await navigator.share({title:'Mum’s SafeTrase FM receiver',url});}catch(e){if(e.name!=='AbortError')notify('Copy the link instead.');}});
    on('revoke',async e=>{e.currentTarget.disabled=true;try{
      try{await api('revoke',{token:s.patientToken});}catch(err){if(![401,404,410].includes(err.status))throw err;}
      await del('settings','pair');ctx.session=null;draw('Family link disconnected.');
    }catch(err){draw(err.message);}});
  }
  draw(pairNote);
}
go(familyView?'receiver':'home');
if(!familyView)showWelcome({firstVisit:true});
window.addEventListener('hashchange',()=>{
  if(new URLSearchParams(location.hash.slice(1)).get('family')!==receiver){
    cleanup();root.replaceChildren();nav.replaceChildren();document.querySelector('#welcome')?.remove();location.reload();
  }
});
if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('/sw.js').catch(()=>{});
