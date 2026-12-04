// Isolated browser contexts are two separate devices; the relay is shared.
// Real mic permission / iOS autoplay / hardware vibration still need a rehearsal.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { localServer } from '../server/local.mjs';
const server=localServer({groqKey:''});server.listen(0,'127.0.0.1');await once(server,'listening');
const origin=`http://127.0.0.1:${server.address().port}`;
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||chromium.executablePath(),headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  const patient=await browser.newContext({viewport:{width:390,height:844},permissions:['microphone']});
  const family=await browser.newContext({viewport:{width:390,height:844},permissions:['microphone']});
  const a=await patient.newPage(),b=await family.newPage(),errors=[],payloads=[];
  for(const p of [a,b]){p.on('pageerror',err=>errors.push(err.message));p.on('request',req=>{if(req.url().endsWith('/api/fm'))payloads.push(req.postData()||'');});}
  const button=(p,name)=>p.getByRole('button',{name,exact:true});
  await a.goto(origin);await button(a,'Play my show').waitFor();
  assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const assets=await a.evaluate(async()=>{const t=await(await fetch('/audio/tracks.json')).json();return await Promise.all(Object.keys(t).map(async k=>{
    const r=await fetch(`/audio/${k}.wav`,{headers:{Range:'bytes=0-43'}});return [r.status,new TextDecoder().decode((await r.arrayBuffer()).slice(0,4))];}));});
  assert.equal(assets.length,8);assert.ok(assets.every(([code,signature])=>code===206&&signature==='RIFF'));
  await button(a,'Family').click();await button(a,'Create family invitation').click();
  const link=await a.locator('#link').inputValue(), invite=new URL(link);assert.match(invite.hash,/^#family=f\./);
  await b.goto(origin+'/'+invite.hash);
  await b.getByRole('heading',{name:'No check-in yet.'}).waitFor();assert.equal(await button(b,'Diary').count(),0);
  await b.locator('input[type=file]').setInputFiles(fileURLToPath(new URL('../public/audio/mum.wav',import.meta.url)));
  await b.getByPlaceholder('A few words about your message').fill('Our lemon tree postcard');
  await button(b,'Schedule message').click();await b.locator('.fmf-clip-list').getByText('Our lemon tree postcard').waitFor();
  assert.equal(await b.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await button(a,'On air').click();
  await a.evaluate(()=>{window.playStartedAt=0;document.querySelector('#listen').addEventListener('click',()=>window.playStartedAt=performance.now(),{capture:true,once:true});});
  await button(a,'Play my show').click();await button(a,'Ⅱ  Pause').waitFor();
  console.log('Tap to playing-state observed (local, warmed Chromium):',Math.round(await a.evaluate(()=>performance.now()-window.playStartedAt)),'ms');
  await button(a,'Next segment →').click();await button(a,'Next segment →').click();await a.getByText('Scheduled family recording',{exact:true}).waitFor();
  await a.getByText('Our lemon tree postcard',{exact:true}).waitFor();await button(a,'Next segment →').click();
  await button(a,'Answer now').click();await button(a,'Yes').click();await button(a,'Answer now').click();
  await button(a,'Tired').click();await a.locator('#words').fill('Private example: my throat still hurts.');
  await a.locator('#carer').check();await a.locator('#rec').click();await a.locator('#stop').waitFor();
  await a.waitForTimeout(500);await a.locator('#stop').click();await a.getByRole('button',{name:'Record again'}).waitFor();
  await button(a,'Review check-in →').click();await a.getByRole('heading',{name:'Does this sound right?'}).waitFor();
  assert.equal(await a.locator('audio[controls]').count(),1);await button(a,'Save privately').click();
  await a.getByRole('heading',{name:'Checked in, Sarah.'}).waitFor();
  const token=new URLSearchParams(invite.hash.slice(1)).get('family');
  const status=async()=>await (await fetch(origin+'/api/fm',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'status',token})})).json();
  assert.equal((await status()).receipt,null);
  const t=performance.now();await button(a,'Send Mum just the receipt').click();
  await b.getByRole('heading',{name:'Sarah checked in ✓'}).waitFor({timeout:32_000});
  const latency=Math.round(performance.now()-t);console.log('Visible family receipt latency (local browser test):',latency,'ms');
  assert.ok(latency<6500,'The open family receiver must update in time for a live demo.');
  assert.deepEqual(Object.keys((await status()).receipt),['day']);assert.ok(!/throat|Carer assisted|Breakfast question: Yes/.test(await b.locator('body').innerText()));
  await button(a,'Open private diary').click();await a.locator('[data-i="0"]').click();await button(a,'Review doctor copy').click();
  assert.match(await a.locator('#copy').inputValue(),/Private example/);
  await a.locator('#copy').fill('Only these words for my doctor.');const download=a.waitForEvent('download');await button(a,'Download this text').click();assert.match((await download).suggestedFilename(),/\.txt$/);
  assert.ok(!payloads.some(p=>p.includes('throat')||p.includes('these words')||p.includes('"mood"')),'Private diary must not enter relay requests');
  await a.reload();await button(a,'Diary').click();await a.locator('[data-i="0"]').click();await a.getByText('Private voice note',{exact:true}).waitFor();
  await button(a,'On air').click();await button(a,'Just check in').click();await a.getByRole('heading',{name:'Checked in, Sarah.'}).waitFor();
  // A static-host-only run retains both roles, allows saving, and labels receipts as previews.
  const solo=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});const c=await solo.newPage();
  await c.route('**/api/fm',r=>r.fulfill({status:503,contentType:'application/json',body:'{"error":"unavailable"}'}));await c.goto(origin);
  await mkdir(new URL('../artifacts/',import.meta.url),{recursive:true});
  await c.screenshot({path:fileURLToPath(new URL('../artifacts/station.png',import.meta.url))});
  await button(c,'Just check in').click();await button(c,'Try a preview receipt').click();await c.getByText('Receipt saved in the same-device preview.',{exact:true}).waitFor();
  await button(c,'Family').click();await button(c,'Open same-device preview →').click();await c.getByRole('heading',{name:'Sarah checked in ✓'}).waitFor();
  // Timed, hands-free turns use the real MediaRecorder with a simulated mic.
  await button(a,'On air').click();await a.getByText('Listening options & accessibility',{exact:true}).click();
  await button(a,'Play with timed voice answers').click();await button(a,'Next segment →').click();await button(a,'Next segment →').click();await button(a,'Next segment →').click();
  await a.locator('#stop').waitFor({timeout:10_000});await a.waitForTimeout(300);await a.locator('#stop').click();
  await a.getByRole('heading',{name:'Your private check-in',exact:true}).waitFor();
  await a.locator('#stop').waitFor({timeout:15_000});await a.waitForTimeout(300);await a.locator('#stop').click();
  await a.getByRole('heading',{name:'Does this sound right?'}).waitFor();assert.equal(await a.locator('audio[controls]').count(),2);
  await a.evaluate(()=>navigator.serviceWorker.ready);await patient.setOffline(true);await a.reload();await button(a,'Play my show').click();await button(a,'Ⅱ  Pause').waitFor();
  assert.deepEqual(errors,[]);console.log('PASS: mobile layout, eight playable assets, two-device postcard and check-in, private voice, review/export, persistence, no-key preview and offline playback.');
}finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
