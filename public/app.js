import {api,audioData,dayKey,del,esc,get,prettyDay,previewApi,put} from './data.js';
import {blankDraft,mountEpisode} from './episode.js';
import {mountDiary} from './diary.js';
import {mountFamily} from './family.js';

const root=document.querySelector('#main'), nav=document.querySelector('#nav'), toast=document.querySelector('#toast');
let page='',cleanup=()=>{},generation=0,toastTimer,creating=null;
function notify(s){clearTimeout(toastTimer);toast.textContent=s;toastTimer=setTimeout(()=>toast.textContent='',4000);}
const receiver=new URLSearchParams(location.hash.slice(1)).get('family');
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
ctx.player.preload='auto';ctx.player.src='/audio/intro.wav';
const sessionReady=receiver?Promise.resolve():get('settings','pair').then(s=>ctx.session=s||null).catch(e=>notify(e.message));
const capReady=api('capabilities').then(c=>Object.assign(ctx.caps,c)).catch(()=>{});
fetch('/audio/tracks.json').then(r=>r.json()).then(t=>ctx.tracks=t).catch(()=>{});
const tags=[['home','On air'],['diary','Diary'],['pair','Family']];
function go(next,options={}){
  if(receiver)next='receiver';
  cleanup();cleanup=()=>{};page=next;const v=++generation;
  nav.innerHTML=receiver?'<span class="badge">Family station</span>':tags.map(([p,s])=>`<button data-page="${p}" ${p===next||p==='home'&&next==='episode'||p==='pair'&&next==='preview'?'aria-current="page"':''}>${s}</button>`).join('');
  nav.querySelectorAll('button').forEach(b=>b.onclick=()=>go(b.dataset.page));
  root.replaceChildren();if(v>1){window.scrollTo(0,0);root.focus({preventScroll:true});}
  if(next==='home')home();
  if(next==='episode')cleanup=mountEpisode(root,ctx,options);
  if(next==='diary')cleanup=mountDiary(root,ctx);
  if(next==='pair')void pairing(v);
  if(next==='receiver'||next==='preview'){
    const real=next==='receiver'||!!ctx.session;
    if(next==='preview'){
      const b=document.createElement('button');b.className='btn';b.style.marginTop='18px';b.textContent='← Back to Sarah’s station';b.onclick=()=>go('pair');root.append(b);
    }
    const host=document.createElement('div');root.append(host);
    cleanup=mountFamily(host,{token:receiver||ctx.session?.familyToken||'preview',api:real?api:previewApi,local:!real,notify});
  }
}
function home(){
  const date=dayKey();
  root.innerHTML=`<div class="dateline"><p class="eyebrow"><span class="line"></span> Your personal radio station</p><time datetime="${date}">${esc(prettyDay(date))}</time></div>
  <section class="hero"><div class="hero-copy"><span class="badge"><span class="dot"></span> Today’s broadcast</span>
    <h1>The Morning <br><em>Edition.</em></h1><p>Good morning, Sarah. A familiar voice, a little music, and a moment that’s just yours.</p>
    <div class="actions"><button id="listen" class="btn primary"><span class="listen-icon" aria-hidden="true">▶</span> Play my show</button><button class="btn" id="quick">Just check in</button></div>
    <span class="caption">About 3 minutes with your answers · Captions included</span></div>
    <figure class="cover"><img src="/edition.svg" width="600" height="490" alt="Station artwork: ripe lemons on a branch above sunlit hills"></figure></section>
  <div class="home-grid"><section><p class="eyebrow"><span class="line"></span> The running order</p><h2>On air today.</h2>
    ${[['01','Hello from the station','Welcome and a fictional places bulletin.'],['02','A voice from home','A morning postcard from Mum, then her question.'],['03','Room for your words','A check-in you can keep entirely to yourself.'],['04','A softer sign-off','Breathing, a listener postcard and the closing tune.']].map(([n,t,s])=>`<div class="item"><span class="number">${n}</span><div><strong>${t}</strong><small>${s}</small></div></div>`).join('')}
  </section><aside class="postcard"><p class="eyebrow">From the family studio</p><blockquote>“The lemon tree’s gone mad. I’m saving you a bag.”</blockquote><p class="small">Mum’s sample postcard. Replace the sample voice with a real message for Sarah.</p><button id="family" class="btn">Open family studio →</button></aside></div>
  <details class="box"><summary><strong>Listening options &amp; accessibility</strong></summary><p>For spoken answers, turn on voice turns: after Mum’s question the microphone records for 7 seconds, and after the private check-in for 20. Both stay on this device. Review before saving. You can also use your device’s Voice Control, keyboard, big buttons or a carer.</p>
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
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){feedback.textContent='Timed voice recording needs HTTPS or localhost. The regular show, buttons and diary still work here.';return;}
    b.disabled=true;feedback.textContent='Allow microphone access for the two timed answers.';
    try{const stream=await navigator.mediaDevices.getUserMedia({audio:true});stream.getTracks().forEach(t=>t.stop());if(page==='home'&&b.isConnected)go('episode',{voiceTurns:true});}
    catch{feedback.textContent='Microphone not available. Play the regular show and use buttons or type.';b.disabled=false;}
  };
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
    root.innerHTML=`<div class="page-top"><p class="eyebrow">Trusted circle / Station settings</p><h1>Family studio.</h1><p class="lead">Let Mum leave a voice postcard. Only a receipt you choose to send comes back to her.</p></div>
     <div class="duo"><section class="box"><p class="eyebrow">01 / Two-device demo</p><h2>${s?'Mum’s private invitation':'Pair a trusted phone.'}</h2>
     ${s?`<p>Open the family link on Mum’s phone. Keep that page open during the demo. Treat the link like a key: anyone with it can receive the receipt and schedule a postcard.</p>
       <div id="qr"></div><label class="formlabel" for="link">Family link</label><input id="link" readonly type="text" value="${esc(url)}"><div class="actions"><button id="copy" class="btn primary">Copy family link</button>${navigator.share?'<button id="sharelink" class="btn">Share link</button>':''}</div>
       ${base.startsWith('http:')?'<p class="caption">Use the same Wi-Fi. On plain HTTP phones can upload a recording, but live microphone access requires HTTPS.</p>':''}
       ${loopback&&base===location.origin?'<p class="warn">This localhost link only opens on this PC. Replace “localhost” with this PC’s Wi-Fi IPv4 address before opening on a phone.</p>':''}
       <details><summary>Disconnect family</summary><p>Revokes this link and removes its scheduled recordings and receipt from the relay. Your private diary stays here.</p><button id="revoke" class="btn warn">Revoke family link</button></details>`:
       `<p>${ctx.caps.pairing?'Create a private invitation for a second phone. Sarah’s diary is never part of the invitation.':'There’s no live relay connected here. Use the same-device preview, run the included local server, or configure the hosted relay.'}</p>${ctx.caps.pairing?'<button id="create" class="btn primary">Create family invitation</button>':''}`}
       <p id="pairError" class="feedback" role="status">${esc(error)}</p></section>
       <section class="postcard"><p class="eyebrow">02 / One-screen demo</p><h2>Step into Mum’s studio.</h2><p>${s?'Preview the paired family receiver on this screen. The phone and this view use the same receipt and schedule.':'Rehearse both roles in one browser without any account, API key or second phone. Receipts and postcards stay in this browser.'}</p><button id="preview" class="btn">Open ${s?'paired family view':'same-device preview'} →</button><p class="caption">No symptoms, private answers, or doctor notes appear in the receiver.</p></section></div>`;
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
go(receiver?'receiver':'home');
if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('/sw.js').catch(()=>{});
