// One output control for the broadcast AND playable notes. It never changes
// microphone capture levels. Preferences belong to this browser and role.
export function mountSound(bar, broadcast, role) {
  const key=`safetrase-fm:sound:${role}`;
  let level=80,muted=false;
  try{
    const saved=JSON.parse(localStorage.getItem(key));
    if(Number.isInteger(saved?.level)&&saved.level>=0&&saved.level<=100)level=saved.level;
    muted=saved?.muted===true;
  }catch{/* Storage is optional for sound. */}
  bar.innerHTML=`<div class="wrap sound-inner" role="group" aria-label="Playback sound">
    <button id="mute" class="sound-toggle" type="button"><span id="sound-icon" aria-hidden="true"></span><span id="mute-label"></span></button>
    <label for="volume">Volume</label><input id="volume" type="range" min="0" max="100" step="1"><output for="volume" aria-hidden="true"></output>
  </div>`;
  const range=bar.querySelector('input'),toggle=bar.querySelector('button'),label=bar.querySelector('#mute-label'),icon=bar.querySelector('#sound-icon'),output=bar.querySelector('output');
  const probe=new Audio();
  let gainNeeded=false,context;
  try{probe.volume=.43;gainNeeded=Math.abs(probe.volume-.43)>.01;}catch{gainNeeded=true;}
  const nodes=new WeakMap();
  const elements=()=>[...document.querySelectorAll('audio'),...(broadcast?[broadcast]:[])];
  const silent=()=>muted||level===0;
  function apply(media){
    media.muted=silent();
    if(!gainNeeded){media.volume=level/100;return;}
    // Some mobile browsers ignore HTMLMediaElement.volume. On those, keep
    // the source at system volume and attenuate its output with Web Audio.
    let node=nodes.get(media);
    if(!node&&context?.state==='running'){
      try{
        const gain=context.createGain(),source=context.createMediaElementSource(media);
        source.connect(gain);gain.connect(context.destination);node={gain,source};nodes.set(media,node);
      }catch{/* Hardware volume remains available for unsupported media. */}
    }
    if(node)node.gain.gain.value=silent()?0:level/100;
  }
  function all(){for(const media of elements())apply(media);}
  function unlock(){
    if(!gainNeeded)return;
    try{
      const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
      context??=new AC();
      if(context.state!=='running')context.resume().then(all).catch(()=>{});
      else all();
    }catch{/* Never block playback if the device has no Web Audio. */}
  }
  function draw(){
    const off=silent();
    range.value=String(off?0:level);
    range.setAttribute('aria-valuetext',`${range.value} percent${off?', muted':''}`);
    output.textContent=`${range.value}%`;
    label.textContent=off?'Unmute':'Mute';
    toggle.setAttribute('aria-label',off?'Unmute audio':'Mute audio');
    icon.innerHTML=`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h4l5-4v14l-5-4H3z"/>${off?'<path d="m16 9 5 6m0-6-5 6"/>':'<path d="M16 8c2 2 2 6 0 8m3-11c4 4 4 10 0 14"/>'}</svg>`;
    all();
  }
  function save(){try{localStorage.setItem(key,JSON.stringify({level,muted}));}catch{}}
  toggle.onclick=()=>{unlock();if(silent()){muted=false;if(!level)level=80;}else muted=true;draw();save();};
  range.oninput=()=>{unlock();const next=Number(range.value);if(next)level=next;muted=next===0;draw();save();};
  if(gainNeeded){
    document.addEventListener('pointerup',unlock,{capture:true,passive:true});
    document.addEventListener('keydown',unlock,true);
  }
  // Preview players are created on demand by the diary and family studio.
  const observer=new MutationObserver(records=>{for(const r of records)for(const n of r.addedNodes){
    if(n.nodeType!==1)continue;if(n.matches('audio'))apply(n);else n.querySelectorAll('audio').forEach(apply);
  }});
  observer.observe(document.querySelector('main'),{childList:true,subtree:true});
  document.addEventListener('play',e=>{if(e.target instanceof HTMLAudioElement)apply(e.target);},true);
  document.addEventListener('volumechange',e=>{
    const media=e.target;if(!(media instanceof HTMLAudioElement))return;
    const next=gainNeeded?level:Math.round(media.volume*100);
    const off=media.muted||next===0;
    if(off===silent()&&(gainNeeded||next===level))return;
    if(next)level=next;muted=off;draw();save();
  },true);
  draw();
}
