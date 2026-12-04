// Only explicitly listed public station assets are cached. Never intercept
// or cache relay requests, private uploads, invitations, or diary data.
const name='safetrase-station-v2.2';
const assets=['/','/index.html','/mark.svg','/edition.svg','/style.css','/family.css','/care.css','/app.js','/family.js','/diary.js','/data.js','/episode.js','/sound.js','/welcome.js','/care.js','/callback.js','/vendor/qrcode.js','/audio/tracks.json',
  ...['intro','places','mum','breakfast','checkin','breathe','listener','signoff'].map(k=>`/audio/${k}.wav`)];
self.addEventListener('install',event=>event.waitUntil(caches.open(name).then(c=>c.addAll(assets)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('safetrase-station-')&&k!==name).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const req=event.request,u=new URL(req.url);
  if(req.method!=='GET'||u.origin!==location.origin||u.search||!assets.includes(u.pathname))return;
  event.respondWith((async()=>{
    const c=await caches.open(name),hit=await c.match(u.pathname);
    if(!hit)return fetch(req);
    const range=req.headers.get('range');
    if(!range)return hit;
    const b=await hit.arrayBuffer(),m=/^bytes=(\d*)-(\d*)$/.exec(range);
    if(!m||(!m[1]&&!m[2]))return new Response(null,{status:416});
    const lo=m[1]?+m[1]:Math.max(0,b.byteLength-Number(m[2])),hi=m[1]&&m[2]?Math.min(+m[2],b.byteLength-1):b.byteLength-1;
    if(lo>hi)return new Response(null,{status:416,headers:{'Content-Range':`bytes */${b.byteLength}`}});
    return new Response(b.slice(lo,hi+1),{status:206,headers:{'Content-Type':hit.headers.get('content-type')||'audio/wav','Accept-Ranges':'bytes','Content-Range':`bytes ${lo}-${hi}/${b.byteLength}`,'Content-Length':String(hi-lo+1)}});
  })());
});
