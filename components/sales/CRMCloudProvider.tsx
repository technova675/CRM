"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Cloud, Download, Loader2, RefreshCw } from "lucide-react";
import { DEFAULT_NOTIFICATION_PREFS, useCRM, type CRMState } from "@/lib/store";
import { approvalPolicy } from "@/lib/domain/approvalPolicy";
import type { CRMLibrary } from "@/lib/domain/crmLibrary";
import { Button } from "@/components/ui";
import { downloadFile } from "@/lib/utils";
import { registerCRMFlush,registerCRMRefresh } from "@/lib/crmSync";
import {rebaseResearchSave} from "@/lib/domain/rebaseResearchSave";
import {mergeLibraries} from "@/lib/domain/mergeLibraries";
import {BROWSER_COLLECTIONS,BROWSER_COLLECTION_LIMITS,BROWSER_SETTINGS,unsavedBrowserData} from "@/lib/domain/browserData";

const keys=["expenses","timeEntries","analyticsFeeds","marketingAutomations","leads","deals","conversations","messages","activities","team","savedViews","outreach","clients","tasks","projects","knowledge","approvals","proposals","meetings","strategies","campaigns","invoices","ads","creatives","concepts","socialPosts","seoProjects","influencers","engagements","assets","reports","recommendations","reportSchedules",...BROWSER_COLLECTIONS] as const;
const settingsKeys=["notificationPrefs","readNotificationIds","permissionOverrides","sequences","suppressions","outreachTemplates","onboardingTemplates","proposalPriceBook",...BROWSER_SETTINGS] as const;
// A library saved before video projects, AI threads, AI tasks, notifications, saved analytics views and
// lead scoring were synced does not contain them: such a collection is empty, and such a setting keeps its current value.
const lateCollections:readonly string[]=BROWSER_COLLECTIONS,lateSettings:readonly string[]=BROWSER_SETTINGS;
const cloudCollections=(data:CRMLibrary)=>Object.fromEntries(keys.map(key=>[key,data[key]??(lateCollections.includes(key)?[]:undefined)]));
const cloudSettings=(data:CRMLibrary)=>{
  const policy=approvalPolicy(data.aiApprovalPolicy);
  return {...Object.fromEntries(settingsKeys.filter(key=>data[key]!==undefined||!lateSettings.includes(key)).map(key=>[key,data[key]])),approvalModes:policy.modes,
    allowAutonomousSpendChanges:policy.allowAutonomousSpendChanges,
    notificationPrefs:data.notificationPrefs??DEFAULT_NOTIFICATION_PREFS,readNotificationIds:data.readNotificationIds??[]};
};
const snapshot=(state:CRMState):CRMLibrary=>({...Object.fromEntries(keys.map(key=>[key,state[key]])),...Object.fromEntries(BROWSER_COLLECTIONS.map(key=>[key,state[key].slice(0,BROWSER_COLLECTION_LIMITS[key])])),...Object.fromEntries(settingsKeys.map(key=>[key,state.settings[key]])),customFields:state.settings.leadCustomFields}) as unknown as CRMLibrary;
// Two collections are not saved to the account and start from sample values. A signed-in workspace must not show
// sample automations as its own, or platforms as connected when nothing was authorized (real status comes from the server).
const withoutSamples=(state:CRMState)=>{
  const sample=new Set(useCRM.getInitialState().automations.map(item=>item.id));
  return {automations:state.automations.filter(item=>!sample.has(item.id)),
    integrations:state.integrations.map(item=>({...item,status:"available" as const,connectedAt:undefined,lastSyncAt:undefined,accounts:undefined}))};
};
// Saved Analytics views were once kept under this key, shared by every account using the browser.
const LEGACY_VIEWS="adbibe.analytics.views.v1";
async function request(init?:RequestInit){
  const response=await fetch("/api/crm/library",{cache:"no-store",...init,signal:AbortSignal.timeout(30000)});
  const data=await response.json();
  if(!response.ok)throw Object.assign(new Error([data.error??"Could not sync CRM",...(data.issues??[])].join(" · ")),{status:response.status});
  return data as {revision:number;data:CRMLibrary;notificationFeed?:import("@/lib/types").Notification[];agencyName?:string};
}

export function CRMCloudProvider({account,children}:{account:{id:string;email:string};children:ReactNode}){
  const [ready,setReady]=useState(false),[error,setError]=useState(""),[saving,setSaving]=useState(false),[dirty,setDirty]=useState(false),[attempt,setAttempt]=useState(0),[conflict,setConflict]=useState(false);const [idle,setIdle]=useState(false);
  const runtime=useRef<{revision:number;json:string;applying:boolean;dirty:boolean;conflict:boolean;timer?:ReturnType<typeof setTimeout>;pending?:Promise<void>;operation?:{id:string;json:string;revision:number};afterSave?:()=>void}|null>(null);
  const save=useCallback(async function saveChanges(){
    const rt=runtime.current;if(!rt||!rt.dirty)return;
    if(rt.pending){await rt.pending;return saveChanges();}
    if(rt.conflict){
      const latest=await request();
      const rebased=rebaseResearchSave(JSON.parse(rt.json) as CRMLibrary,snapshot(useCRM.getState()),latest.data)??mergeLibraries(JSON.parse(rt.json) as CRMLibrary,snapshot(useCRM.getState()),latest.data);
      if(!rebased)throw new Error("The same CRM record changed on both laptops. Export unsaved changes, then review the latest CRM before re-entering them.");
      rt.revision=latest.revision;rt.operation=undefined;rt.json=JSON.stringify(latest.data);
      rt.applying=true;
      try{useCRM.setState(state=>({...cloudCollections(rebased),settings:{...state.settings,...cloudSettings(rebased),leadCustomFields:rebased.customFields}}));}
      finally{rt.applying=false;}
      rt.conflict=false;setConflict(false);rt.dirty=true;setDirty(true);setError("");
    }
    const json=JSON.stringify(snapshot(useCRM.getState()));
    if(json===rt.json){rt.dirty=false;setDirty(false);return;}
    // Preserve the operation ID on uncertain network failures, even if more edits arrive.
    const operation=rt.operation??{id:crypto.randomUUID(),json,revision:rt.revision};rt.operation=operation;
    setSaving(true);setError("");
    rt.pending=(async()=>{
      try{
        const result=await request({method:"PUT",headers:{"content-type":"application/json","x-workspace-account":useCRM.getState().currentUserId},body:JSON.stringify({revision:operation.revision,operationId:operation.id,data:JSON.parse(operation.json)})});
        rt.revision=result.revision;rt.operation=undefined;rt.afterSave?.();rt.afterSave=undefined;
        if(result.data){
          if(JSON.stringify(snapshot(useCRM.getState()))!==operation.json){rt.conflict=true;setConflict(true);throw new Error("Onboarding was saved while you made additional edits. Export unsaved changes, then reload the latest CRM to keep both versions reviewable.");}
          rt.applying=true;useCRM.setState(state=>({...cloudCollections(result.data),settings:{...state.settings,...cloudSettings(result.data),leadCustomFields:result.data.customFields}}));rt.applying=false;
          rt.json=JSON.stringify(snapshot(useCRM.getState()));
        }else rt.json=operation.json;
        rt.dirty=JSON.stringify(snapshot(useCRM.getState()))!==rt.json;setDirty(rt.dirty);
      }catch(err){
        if((err as {status?:number}).status===409&&JSON.stringify(snapshot(useCRM.getState()))===operation.json){
          try{
            const latest=await request();
            const rebased=rebaseResearchSave(JSON.parse(rt.json) as CRMLibrary,JSON.parse(operation.json) as CRMLibrary,latest.data)??mergeLibraries(JSON.parse(rt.json) as CRMLibrary,JSON.parse(operation.json) as CRMLibrary,latest.data);
            if(rebased){
              rt.revision=latest.revision;rt.operation=undefined;rt.json=JSON.stringify(latest.data);
              rt.applying=true;
              try{useCRM.setState(state=>({...cloudCollections(rebased),settings:{...state.settings,...cloudSettings(rebased),leadCustomFields:rebased.customFields}}));}
              finally{rt.applying=false;}
              rt.dirty=true;setDirty(true);setError("");return;
            }
          }catch{/* Preserve local edits and show the original conflict for manual review. */}
        }
        if((err as {status?:number}).status===409){rt.conflict=true;setConflict(true);}
        setError(err instanceof Error?err.message:"Could not sync CRM");throw err;
      }
      finally{rt.pending=undefined;setSaving(false);}
    })();
    await rt.pending;if(rt.dirty)await saveChanges();
  },[]);

  useEffect(()=>{
    let live=true;let unsubscribe:(()=>void)|undefined;
    const apply=(data:CRMLibrary,notificationFeed:CRMState["accountNotifications"] = [])=>{
      const rt=runtime.current;if(rt)rt.applying=true;
      useCRM.setState(state=>({...cloudCollections(data),...withoutSamples(state),currentUserId:account.id,accountNotifications:notificationFeed,settings:{...state.settings,...cloudSettings(data),leadCustomFields:data.customFields}}));
      if(rt)rt.applying=false;
    };
    void(async()=>{
      try{
        const localKey="adbibe-os-v3:"+account.id;
        try{
          const legacy=localStorage.getItem("adbibe-os-v3");
          if(!localStorage.getItem(localKey)&&legacy&&JSON.parse(legacy).state?.currentUserId===account.id)localStorage.setItem(localKey,legacy);
        }catch{/* Private browsing can block persistence. */}
        useCRM.persist.setOptions({name:localKey});
        await useCRM.persist.rehydrate();
        // Without a local copy for this account, memory may still hold another account's data: drop it.
        if(useCRM.getState().currentUserId!==account.id)useCRM.setState(useCRM.getInitialState(),true);
        // This browser's own copy of the account, read before the saved library replaces it.
        const browser=useCRM.getState().currentUserId===account.id?useCRM.getState():undefined;
        // Back up only data this browser saved for this same account.
        if(useCRM.getState().currentUserId===account.id){
        try {
          const saved=useCRM.getState();
          const key="adbibe-expense-backup-v1:"+account.id;
          if(saved.expenses.length&&!localStorage.getItem(key))
            localStorage.setItem(key,JSON.stringify(saved.expenses));
        } catch {}
        try{if(!localStorage.getItem("adbibe-creative-browser-backup-v1:"+account.id))localStorage.setItem("adbibe-creative-browser-backup-v1:"+account.id,JSON.stringify({concepts:useCRM.getState().concepts,creatives:useCRM.getState().creatives}));}catch{}
        try{if(!localStorage.getItem("adbibe-client360-browser-backup-v1:"+account.id))localStorage.setItem("adbibe-client360-browser-backup-v1:"+account.id,JSON.stringify(snapshot(useCRM.getState())));}catch{}
        try{if(!localStorage.getItem("adbibe-proposal-browser-backup-v1:"+account.id))localStorage.setItem("adbibe-proposal-browser-backup-v1:"+account.id,JSON.stringify(snapshot(useCRM.getState())));}catch{}
        try{if(!localStorage.getItem("adbibe-pipeline-onboarding-browser-backup-v1:"+account.id))localStorage.setItem("adbibe-pipeline-onboarding-browser-backup-v1:"+account.id,JSON.stringify(snapshot(useCRM.getState())));}catch{}
        // Preserve pre-cloud browser data for recovery; never silently attach it to an account.
        try{if(!localStorage.getItem("adbibe-crm-browser-backup-v1:"+account.id))localStorage.setItem("adbibe-crm-browser-backup-v1:"+account.id,JSON.stringify(snapshot(useCRM.getState())));}catch{}
        }
        const result=await request();if(!live)return;
        runtime.current={revision:result.revision,json:JSON.stringify(result.data),applying:false,dirty:false,conflict:false};
        // Records and settings that only ever existed in this browser are uploaded once, then the account is the source.
        const uploadedKey="adbibe-browser-data-saved-v1:"+account.id;
        const upload=(()=>{
          try{
            if(localStorage.getItem(uploadedKey))return null;
            const legacyViews:unknown=JSON.parse(localStorage.getItem(LEGACY_VIEWS)??"[]"),sample=useCRM.getInitialState();
            return unsavedBrowserData({
              local:{...(browser?{...Object.fromEntries(BROWSER_COLLECTIONS.map(key=>[key,browser[key]])),...Object.fromEntries(BROWSER_SETTINGS.map(key=>[key,browser.settings[key]]))}:{}),
                analyticsViews:[...(browser?.analyticsViews??[]),...(Array.isArray(legacyViews)?legacyViews:[])]},
              saved:result.data,sampleIds:new Set(BROWSER_COLLECTIONS.flatMap(key=>sample[key].map(item=>item.id))),defaults:sample.settings,
            });
          }catch{return null;} // Storage is blocked or holds unreadable data: nothing to upload.
        })();
        const uploaded=()=>{try{localStorage.setItem(uploadedKey,"1");localStorage.removeItem(LEGACY_VIEWS);}catch{/* Storage can be blocked. */}};
        apply(result.data,result.notificationFeed);if(result.agencyName)useCRM.setState(state=>({settings:{...state.settings,agencyName:result.agencyName!}}));
        // The baseline is what the account holds, so anything added from this browser below counts as an unsaved change.
        const baseline=snapshot(useCRM.getState()) as unknown as Record<string,unknown>;
        if(upload){
          for(const key of Object.keys(upload.settings))delete baseline[key];
          useCRM.setState(state=>({...upload.collections,settings:{...state.settings,...upload.settings}}) as Partial<CRMState>);
        }
        runtime.current.json=JSON.stringify(baseline);setReady(true);setError("");setDirty(false);setConflict(false);
        unsubscribe=useCRM.subscribe((state,previous)=>{
          const rt=runtime.current;if(!rt||rt.applying)return;
          if(keys.every(key=>state[key]===previous[key])&&settingsKeys.every(key=>state.settings[key]===previous.settings[key])&&state.settings.leadCustomFields===previous.settings.leadCustomFields)return;
          rt.dirty=true;setDirty(true);clearTimeout(rt.timer);rt.timer=setTimeout(()=>void save().catch(()=>{}),400);
        });
        if(upload){const rt=runtime.current;rt.afterSave=uploaded;rt.dirty=true;setDirty(true);rt.timer=setTimeout(()=>void save().catch(()=>{}),400);}
        else uploaded();
      }catch(err){if(live)setError(err instanceof Error?err.message:"Could not open CRM library");}
    })();
    const refresh=async()=>{
      const rt=runtime.current;if(!rt||rt.dirty||rt.pending||document.visibilityState==="hidden"||useCRM.getState().leads.some(lead=>lead.research?.status==="running"))return;
      try{const result=await request();if(!live||rt.dirty||rt.pending)return;if(result.revision!==rt.revision){apply(result.data,result.notificationFeed);rt.revision=result.revision;rt.json=JSON.stringify(snapshot(useCRM.getState()));}else if(result.notificationFeed)useCRM.setState({accountNotifications:result.notificationFeed});setError("");}catch(err){if(live)setError(err instanceof Error?err.message:"Could not refresh CRM");}
    };
    const beforeUnload=(event:BeforeUnloadEvent)=>{if(runtime.current?.dirty){event.preventDefault();event.returnValue="";}};
    const interval=setInterval(()=>void refresh(),15000);
    window.addEventListener("focus",refresh);window.addEventListener("beforeunload",beforeUnload);
    const clearFlush=registerCRMFlush(save);const clearRefresh=registerCRMRefresh(refresh);
    return()=>{live=false;unsubscribe?.();clearInterval(interval);if(runtime.current?.timer)clearTimeout(runtime.current.timer);window.removeEventListener("focus",refresh);window.removeEventListener("beforeunload",beforeUnload);clearFlush();clearRefresh();runtime.current=null;};
  },[account.id,attempt,save]);

  // "Saved" is only news for a moment. Left on screen it permanently covers filters and buttons, most of all on phones.
  const settled=!saving&&!dirty&&!error;
  useEffect(()=>{if(!settled)return;const timer=setTimeout(()=>setIdle(true),2500);return()=>{clearTimeout(timer);setIdle(false);};},[settled]);
  if(!ready)return <div className="grid min-h-dvh place-items-center p-6"><div className="max-w-lg space-y-4 text-center">{error?<><p role="alert">{error}</p><Button onClick={()=>{setError("");setAttempt(value=>value+1);}}>Retry CRM connection</Button></>:<p className="flex items-center gap-2 text-sm text-fg-2" role="status"><Loader2 size={18} className="motion-safe:animate-spin" aria-hidden="true"/>Opening your CRM library…</p>}</div></div>;
  return <>{children}<aside aria-label="CRM sync status" hidden={idle} className="no-print fixed bottom-4 right-4 z-40 max-w-[min(440px,calc(100vw-32px))] rounded-xl border border-border bg-surface p-3 shadow-pop"><div className="flex items-center gap-2 text-xs text-fg-2" role="status">{saving?<Loader2 size={15} className="motion-safe:animate-spin" aria-hidden="true"/>:<Cloud size={15} aria-hidden="true"/>}{saving?"Saving CRM changes…":error?"CRM sync needs attention":dirty?"CRM changes waiting to save":"CRM saved to your account"}</div>{error&&<div className="mt-2 space-y-2"><p role="alert" className="text-xs leading-6 text-danger">{error}</p><div className="flex flex-wrap gap-2"><Button size="xs" icon={<Download size={14}/>} onClick={()=>downloadFile("crm-unsaved-backup.json",JSON.stringify(snapshot(useCRM.getState()),null,2),"application/json")}>Export unsaved changes</Button>{conflict?<><Button size="xs" icon={<RefreshCw size={14}/>} onClick={()=>void save().catch(cause=>setError(cause instanceof Error?cause.message:"Safe merge failed"))}>Try safe merge</Button><Button size="xs" onClick={()=>{if(confirm("Reload the cloud CRM? Export your unsaved changes first; they will be replaced.")) {setReady(false);setError("");setAttempt(value=>value+1);}}}>Reload latest CRM</Button></>:<Button size="xs" icon={<RefreshCw size={14}/>} onClick={()=>void save().catch(()=>{})}>Retry save</Button>}</div></div>}</aside></>;
}
