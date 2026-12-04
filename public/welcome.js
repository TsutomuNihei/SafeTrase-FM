// First visit, not an account login. The family receiver never mounts this.
const guideKey='safetrase-fm:welcome:seen';
const pages=[
  ['Family','Invite your people.','Share a Family invitation so they can leave a voice message. Your diary stays private.'],
  ['On air','Start with a familiar voice.','Press Play every day or whenever you like. Short on energy? Choose “Just check in”.'],
  ['Diary','Keep your own record.','Open Diary to revisit a check-in. Review a copy before sharing it with your doctor.']
];
let seen=false;
try{seen=localStorage.getItem(guideKey)==='yes';}catch{}
export function showWelcome({firstVisit=false}={}){
  if((firstVisit&&seen)||document.querySelector('#welcome'))return;
  const returnTo=document.activeElement,box=document.createElement('dialog');
  box.id='welcome';box.className='welcome';box.setAttribute('aria-labelledby','guide-heading');box.setAttribute('aria-describedby','guide-copy');
  document.body.append(box);
  let step=0;
  function close(){
    seen=true;try{localStorage.setItem(guideKey,'yes');}catch{}
    box.close();box.remove();
    const target=returnTo instanceof HTMLElement&&returnTo!==document.body&&returnTo.isConnected?returnTo:document.getElementById('listen');
    target?.focus({preventScroll:true});
  }
  function draw(){
    const [where,title,copy]=pages[step];
    box.innerHTML=`<div class="guide-top"><span class="eyebrow">Station guide</span><button type="button" class="guide-skip">Skip tour</button></div>
      <div class="guide-meter" aria-hidden="true">${pages.map((_,i)=>`<i class="${i<=step?'done':''}"></i>`).join('')}</div>
      <p class="badge">${step+1} of 3 · ${where}</p>
      <h2 tabindex="-1" id="guide-heading">${title}</h2><p id="guide-copy">${copy}</p>
      <div class="actions">${step?'<button type="button" id="guide-back" class="btn">Back</button>':''}<button type="button" class="btn primary" id="guide-next">${step===2?'Done':'Next →'}</button></div>`;
    box.querySelector('.guide-skip').onclick=close;
    const back=box.querySelector('#guide-back');if(back)back.onclick=()=>{step--;draw();};
    box.querySelector('#guide-next').onclick=()=>{if(step===2)close();else{step++;draw();}};
    if(box.open)box.querySelector('h2').focus();
  }
  box.addEventListener('cancel',e=>{e.preventDefault();close();});
  draw();box.showModal();box.querySelector('h2').focus();
}
