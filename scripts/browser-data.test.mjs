import test from "node:test";
import assert from "node:assert/strict";
import {unsavedBrowserData,BROWSER_COLLECTION_LIMITS} from "../lib/domain/browserData.ts";

const defaults={scoringCriteria:[{key:"fit",label:"Fit",weight:10,enabled:true}],qualifyThreshold:60};
const sampleIds=new Set(["vid_sample","ait_1"]);
const run=(local,saved={})=>unsavedBrowserData({local,saved,sampleIds,defaults});

test("records that exist only in the browser are added in front of what the account already has",()=>{
  const result=run({threads:[{id:"t_new"},{id:"t_saved",title:"stale browser copy"}]},{threads:[{id:"t_saved",title:"account copy"}]});
  assert.deepEqual(result.collections.threads,[{id:"t_new"},{id:"t_saved",title:"account copy"}]);
});

test("sample records are never uploaded to an account",()=>{
  assert.equal(run({videos:[{id:"vid_sample"}],aiTasks:[{id:"ait_1"}]}),null);
  assert.deepEqual(run({videos:[{id:"vid_sample"},{id:"vid_mine"}]}).collections,{videos:[{id:"vid_mine"}]});
});

test("nothing is uploaded when the account already has every record and setting",()=>{
  assert.equal(run({threads:[{id:"a"}],qualifyThreshold:45},{threads:[{id:"a"}],qualifyThreshold:70}),null);
  assert.equal(run({},{}),null);
});

test("a setting is uploaded only when the account has no value and the browser's differs from the default",()=>{
  assert.equal(run({qualifyThreshold:60,scoringCriteria:structuredClone(defaults.scoringCriteria)}),null);
  assert.deepEqual(run({qualifyThreshold:45}).settings,{qualifyThreshold:45});
  assert.equal(run({qualifyThreshold:45},{qualifyThreshold:60}),null);
});

test("duplicates and records without a usable id are dropped, and each collection stays within its limit",()=>{
  assert.deepEqual(run({analyticsViews:[{id:"v"},{id:"v"},{name:"no id"},null,{id:""},{id:"x".repeat(151)}]}).collections.analyticsViews,[{id:"v"}]);
  const many=Array.from({length:BROWSER_COLLECTION_LIMITS.notifications+20},(_,i)=>({id:"n"+i}));
  const merged=run({notifications:many},{notifications:[{id:"old"}]}).collections.notifications;
  assert.equal(merged.length,BROWSER_COLLECTION_LIMITS.notifications);
  assert.equal(merged[0].id,"n0");
});
