import {api,esc} from './data.js';

// The optional shared-receipt reminder is separate from Sarah's private plan.
// The family sees a call request only when due, never the rule or diary.
export function mountCallback(host,ctx,sessionReady){
  let live=true,rule=null,busy=false,loaded=false,error='',paired=false;
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  host.className='measure';
  host.innerHTML=`<details class="box" id="callback-options"><summary><strong>Ask family to call me</strong> · optional</summary><div id="callback-body"></div></details>`;
  const box=host.querySelector('details'),body=host.querySelector('#callback-body');
  const render=()=>{
    if(!live)return;
    if(!loaded){body.innerHTML='<p role="status">Checking your family link…</p>';return;}
    if(!paired){body.innerHTML='<p>Invite a family member first.</p><button class="btn" type="button">Open Family</button>';body.querySelector('button').onclick=()=>ctx.go('pair');return;}
    if(error){body.innerHTML=`<p class="feedback" role="status">${esc(error)}</p><button type="button" class="btn">Retry</button>`;body.querySelector('button').onclick=load;return;}
    body.innerHTML=`<p>After days without a <strong>shared receipt</strong>, Mum’s open family room can show “Please call Sarah”. Private entries don’t count. No calls are automatic.</p>
    <p class="badge">${rule?'Reminder on':'Off'}</p>
    <form><label class="formlabel" for="callback-days">Days without a receipt</label>
      <select id="callback-days" class="care-select">${Array.from({length:14},(_,i)=>`<option value="${i+1}" ${i+1===(rule?.days||3)?'selected':''}>${i+1}</option>`).join('')}</select>
      <label class="formlabel" for="callback-phone">Sarah’s number (optional)</label>
      <input id="callback-phone" type="tel" autocomplete="off" maxlength="24" value="${esc(rule?.phone||'')}">
      <p class="caption">Family sees this number only with the call request. Your doctor’s details stay private.</p>
      <div class="actions"><button type="submit" class="btn primary">${rule?'Update callback reminder':'Enable family reminder'}</button>
      ${rule?'<button id="callback-off" type="button" class="btn">Turn off reminder</button>':''}</div>
      <p class="feedback" role="status"></p></form>`;
    const form=body.querySelector('form');
    async function save(off){
      if(busy)return;
      const phone=form.querySelector('input').value.trim().replace(/[ ().-]/g,'').replace(/^00/,'+');
      const next=off?null:{days:Number(form.querySelector('select').value),phone};
      const status=form.querySelector('[role=status]');
      if(!off&&phone&&(!/^(?:\+[1-9]\d{6,14}|\d{7,15})$/.test(phone)||/^\+?(\d)\1+$/.test(phone))){status.textContent='Enter Sarah’s full phone number, or leave it blank.';return;}
      busy=true;form.querySelectorAll('button,select,input').forEach(x=>x.disabled=true);
      try{
        await api('setCallback',{token:ctx.session.patientToken,rule:next,...(next?{zone}:{})});
        rule=next;if(live){render();ctx.notify(off?'Family reminder turned off.':'Family reminder saved.');}
      }catch(e){if(live){status.textContent=`Change not confirmed. ${e.message}`;form.querySelectorAll('button,select,input').forEach(x=>x.disabled=false);}}
      finally{busy=false;}
    }
    form.onsubmit=e=>{e.preventDefault();void save(false);};
    const disable=form.querySelector('#callback-off');if(disable)disable.onclick=()=>save(true);
  };
  async function load(){
    loaded=false;error='';render();await sessionReady;if(!live)return;paired=!!ctx.session;
    try {if(paired)({rule}=await api('getCallback',{token:ctx.session.patientToken}));}
    catch(e){error=e.status===400?'This relay needs the updated server. Restart it or use the updated demo link.':e.message;}
    loaded=true;render();
  }
  box.addEventListener('toggle',()=>{if(box.open&&!loaded)void load();});
  return ()=>{live=false;};
}

export function familyCallbackView(host){
  host.hidden=true;
  host.className='box measure';
  host.setAttribute('aria-live','polite');
  let current=null;
  return request=>{
    const signature=request?String(request.phone||'') : null;
    if(signature===current)return;
    current=signature;host.replaceChildren();host.hidden=!request;
    if(!request)return;
    const title=document.createElement('h2');title.textContent='Please call Sarah.';
    const p=document.createElement('p');p.textContent='Sarah asked for a call when a shared check-in is overdue.';
    host.append(title,p);
    if(/^\+?[0-9]{6,15}$/.test(signature)){
      const link=document.createElement('a');link.href='tel:'+signature;link.className='btn primary';link.textContent='Call Sarah';host.append(link);
    }else p.textContent+=' Use the number you have for her.';
  };
}
