// Verifies that data once kept only in the browser (video projects, AI threads and tasks, notifications,
// saved analytics views, lead scoring) is saved to the account. Uses disposable accounts and a disposable Chrome profile.
import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {createTestAccount,TestBrowser} from "./reportAuthFixture.mjs";
import {campaignBrowser} from "./campaignBrowser.mjs";

const read=async api=>(await api.request("/api/crm/library")).json();
const put=(api,body)=>api.request("/api/crm/library",{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify({...body,operationId:crypto.randomUUID()})});
const at=new Date().toISOString();
const videoSettings={aspect:"9:16",targetDurationSec:30,captionStyle:"Clean subtitles",brandTemplate:"Default",music:"None",pace:"Medium",removeSilences:true,autoBroll:false,hookOptimization:true};
let account,other,device,browser;
try{
  // ---- Save API ----
  account=await createTestAccount();other=await createTestAccount();
  const api=new TestBrowser(),stranger=new TestBrowser();await api.signIn(account);await stranger.signIn(other);
  let library=await read(api);
  for(const key of ["videos","threads","aiTasks","notifications","analyticsViews","scoringCriteria","qualifyThreshold"])assert.equal(library.data[key],undefined,key+" should not exist before the first save");
  const added={
    videos:[{id:"vid_api",title:"Launch reel",objective:"Test",status:"Uploading",settings:videoSettings,assets:[],tracks:[],versions:[],reviewNotes:[],ownerId:account.id,createdAt:at,updatedAt:at}],
    threads:[{id:"th_api",title:"Which campaign is best?",messages:[{role:"user",content:"Which campaign is best?",at}],createdAt:at,ownerId:account.id}],
    aiTasks:[{id:"ait_api",agent:"sales",title:"Researched a lead",input:"manual",status:"done",credits:2,createdAt:at}],
    notifications:[{id:"nt_api",at,title:"Saved to the account",body:"",read:false,kind:"info"}],
    analyticsViews:[{id:"sv_api",name:"Platform by CPA",dimension:"Platform",metric:"cpa",days:"30",compare:true}],
    scoringCriteria:[{key:"budget",label:"Budget fit",weight:25,enabled:true}],qualifyThreshold:72,
  };
  let response=await put(api,{revision:library.revision,data:{...library.data,...added}});
  assert.equal(response.status,200,JSON.stringify(await response.clone().json()));
  library=await read(api);
  for(const [key,value] of Object.entries(added))assert.deepEqual(library.data[key],value,key+" was not saved to the account");

  // A browser tab opened before this release sends none of the new fields; they must survive its save.
  const legacyTab=structuredClone(library.data);for(const key of Object.keys(added))delete legacyTab[key];
  response=await put(api,{revision:library.revision,data:legacyTab});assert.equal(response.status,200,JSON.stringify(await response.clone().json()));
  library=await read(api);
  for(const [key,value] of Object.entries(added))assert.deepEqual(library.data[key],value,key+" was erased by an older tab");

  response=await put(api,{revision:library.revision,data:{...library.data,threads:[added.threads[0],added.threads[0]]}});
  assert.equal(response.status,400);assert.match((await response.json()).error,/Duplicate record IDs in threads/);
  assert.equal((await read(stranger)).data.threads,undefined,"another account can read these records");
  console.log("PASS save API: all seven fields are stored, survive an older tab's save, reject duplicate IDs and stay private to the account.");

  // ---- A browser that already holds unsaved records for the account ----
  device=await createTestAccount();const session=new TestBrowser();await session.signIn(device);
  const browserCopy={state:{currentUserId:device.id,
    threads:[{id:"th_browser",title:"Thread only in this browser",messages:[{role:"user",content:"hello",at}],createdAt:at,ownerId:device.id}],
    videos:[{id:"vid_bloom_serum",title:"Sample project",objective:"",status:"Uploading",settings:videoSettings,assets:[],tracks:[],versions:[],reviewNotes:[],ownerId:device.id,createdAt:at,updatedAt:at},
      {id:"vid_browser",title:"Video only in this browser",objective:"",status:"Uploading",settings:videoSettings,assets:[],tracks:[],versions:[],reviewNotes:[],ownerId:device.id,createdAt:at,updatedAt:at}],
    aiTasks:[{id:"ait_1",agent:"sales",title:"Sample task",input:"",status:"done",credits:1,createdAt:at},{id:"ait_browser",agent:"sales",title:"Task only in this browser",input:"",status:"done",credits:2,createdAt:at}],
    notifications:[{id:"nt_browser",at,title:"Notification only in this browser",body:"",read:false,kind:"info"}],
    settings:{qualifyThreshold:45}},version:0};
  const legacyViews=[{id:"sv_browser",name:"View only in this browser",dimension:"Platform",metric:"cpa",days:"30",compare:true}];
  browser=await campaignBrowser();
  await browser.command("Network.enable");await browser.command("Page.enable");
  await browser.command("Network.setCookies",{cookies:[...session.cookies].map(([name,value])=>({name,value,url:session.base}))});
  await browser.command("Emulation.setDeviceMetricsOverride",{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  // Seed the browser copy once, before any application code runs.
  await browser.command("Page.addScriptToEvaluateOnNewDocument",{source:`if(location.origin===${JSON.stringify(session.base)}&&!localStorage.getItem("test-seeded")){localStorage.setItem("test-seeded","1");localStorage.setItem("adbibe-os-v3:${device.id}",${JSON.stringify(JSON.stringify(browserCopy))});localStorage.setItem("adbibe.analytics.views.v1",${JSON.stringify(JSON.stringify(legacyViews))});for(const tour of ["dashboard","video","command","analytics"])localStorage.setItem("crm-tour-seen:${device.id}:"+tour,"1");}`});
  const savedFlag=`localStorage.getItem("adbibe-browser-data-saved-v1:${device.id}")==="1"`;
  await browser.command("Page.navigate",{url:session.base+"/video"});
  await browser.wait(savedFlag,120000);
  let saved=(await read(session)).data;
  assert.deepEqual(saved.threads.map(item=>item.id),["th_browser"]);
  assert.deepEqual(saved.videos.map(item=>item.id),["vid_browser"],"sample video projects must not be uploaded");
  assert.deepEqual(saved.aiTasks.map(item=>item.id),["ait_browser"],"sample AI tasks must not be uploaded");
  assert.deepEqual(saved.notifications.map(item=>item.id),["nt_browser"]);
  assert.deepEqual(saved.analyticsViews.map(item=>item.id),["sv_browser"]);
  assert.equal(saved.qualifyThreshold,45);
  assert.equal(await browser.evaluate(`localStorage.getItem("adbibe.analytics.views.v1")`),null,"the shared legacy views key should be cleared after upload");
  await browser.wait(`document.body.innerText.includes("Video only in this browser")`);
  assert.equal(await browser.evaluate(`document.body.innerText.includes("Sample project")||document.body.innerText.includes("Vitamin C serum")`),false,"sample projects are still shown to a real account");
  // The usage tile shows the account's metered minutes, not the sample figure of 212.
  await browser.wait(String.raw`/Draft minutes this month\s*0\s*\/\s*\d+/.test(document.body.innerText)`);
  assert.equal(await browser.evaluate(`document.body.innerText.includes("212")`),false,"the sample video usage figure is still shown");
  await mkdir("artifacts",{recursive:true});await browser.screenshot("artifacts/browser-data-video.png");
  console.log("PASS first load: records held only by the browser were uploaded once; sample records were left out.");

  // ---- Deleting on another device must not be undone by this browser's stale copy ----
  let current=await read(session);
  response=await put(session,{revision:current.revision,data:{...current.data,threads:[]}});assert.equal(response.status,200,JSON.stringify(await response.clone().json()));
  assert.ok(JSON.parse(await browser.evaluate(`localStorage.getItem("adbibe-os-v3:${device.id}")`)).state.threads.some(item=>item.id==="th_browser"),"test setup: the browser copy should still hold the deleted thread");
  await browser.command("Page.navigate",{url:session.base+"/command"});
  await browser.wait(`(()=>{const copy=JSON.parse(localStorage.getItem("adbibe-os-v3:${device.id}")??"{}");return copy.state&&copy.state.threads.length===0;})()`,120000);
  await new Promise(done=>setTimeout(done,2500));
  assert.deepEqual((await read(session)).data.threads,[],"a thread deleted elsewhere was restored from the browser copy");
  // A new account has built no workflows, so none may be reported as active.
  await browser.wait(String.raw`/Active automations\s*0\s*0 runs/.test(document.body.innerText)`);
  await browser.screenshot("artifacts/browser-data-command.png");
  await browser.command("Page.navigate",{url:session.base+"/settings?tab=data"});
  await browser.wait(`document.body.innerText.includes("Export all data")`,120000);
  assert.equal(await browser.evaluate(`/reset/i.test(document.querySelector("main")?.innerText??document.body.innerText)`),false,"a reset control is still offered for a saved workspace");
  await browser.screenshot("artifacts/browser-data-settings.png");
  console.log("PASS later loads: the account is the source; a stale browser copy does not bring deleted records back. No sample automations, usage figures or reset control are shown.");

  // ---- A browser with no copy at all (new device, or after signing out) gets everything from the account ----
  await browser.evaluate(`(()=>{for(const key of Object.keys(localStorage))if(key!=="test-seeded"&&!key.startsWith("crm-tour-seen"))localStorage.removeItem(key);})()`);
  await browser.command("Page.navigate",{url:session.base+"/analytics"});
  await browser.wait(`(()=>{const copy=JSON.parse(localStorage.getItem("adbibe-os-v3:${device.id}")??"{}");return copy.state&&copy.state.currentUserId===${JSON.stringify(device.id)}&&copy.state.videos.length===1;})()`,120000);
  const fresh=JSON.parse(await browser.evaluate(`localStorage.getItem("adbibe-os-v3:${device.id}")`)).state;
  assert.deepEqual(fresh.videos.map(item=>item.id),["vid_browser"]);assert.deepEqual(fresh.aiTasks.map(item=>item.id),["ait_browser"]);
  assert.deepEqual(fresh.notifications.map(item=>item.id),["nt_browser"]);assert.deepEqual(fresh.analyticsViews.map(item=>item.id),["sv_browser"]);
  assert.equal(fresh.settings.qualifyThreshold,45);
  await browser.screenshot("artifacts/browser-data-analytics.png");
  console.log("PASS new device: a browser with no local copy loads video projects, AI tasks, notifications, saved views and scoring from the database.");
}catch(error){if(browser){await mkdir("artifacts",{recursive:true});await browser.screenshot("artifacts/browser-data-failure.png").catch(()=>{});}throw error;}
finally{await browser?.close();for(const item of [account,other,device])if(item)await item.remove();}
