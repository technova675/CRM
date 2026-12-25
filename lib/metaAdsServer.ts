import "server-only";
import {createHash,createHmac,randomBytes,timingSafeEqual} from "node:crypto";
import {ownedLibrary} from "./outreachServer";
import {mutateMedia} from "./mediaServer";
import {openSecret,sealSecret,vaultConfigured,workspaceCryptoKey,type SealedCredential} from "./workspaceVault";
import {recordAudit} from "./auditServer";
import type {CRMLibrary} from "./domain/crmLibrary";
import type {MediaMetricRow} from "./types";

/** Official Meta Marketing API, read only (ads_read), through Facebook Login for Business. One connection per client; tokens are sealed and never leave the server. */
export class MetaAdsError extends Error{constructor(message:string,public status=400){super(message);}}

export type MetaAdsLink={
  account:string;connectedAt:string;connectedBy:string;credential:SealedCredential;expiresAt?:string;
  adAccountId?:string;
  /** Adbibe campaign id → the Meta campaign it syncs from. */
  campaignMap?:Record<string,{adAccountId:string;metaCampaignId:string;name:string}>;
  lastSyncAt?:string;lastError?:string;
};
export type PublicMetaAdsLink=Omit<MetaAdsLink,"credential"|"connectedBy">;

const TIMEOUT=20000;
const appId=()=>process.env.META_APP_ID?.trim()??"";
const appSecret=()=>process.env.META_APP_SECRET?.trim()??"";
const configId=()=>process.env.META_ADS_CONFIG_ID?.trim()??"";
const version=()=>/^v\d+\.\d+$/.test(process.env.META_GRAPH_VERSION??"")?process.env.META_GRAPH_VERSION!:"v27.0";
const graph=()=>`https://graph.facebook.com/${version()}`;
const slot=(clientId:string)=>`meta-ads:${clientId}`;
export const metaAdsReady=()=>!!appId()&&!!appSecret()&&!!configId()&&vaultConfigured();

// ---------- storage ----------
export function publicMetaAdsLink(link:MetaAdsLink):PublicMetaAdsLink{const {credential,connectedBy,...visible}=link;void credential;void connectedBy;return visible;}
/** Connections of clients that are still in the account. */
export function publicMetaAdsLinks(library?:CRMLibrary|null):Record<string,PublicMetaAdsLink>{
  const ids=new Set(library?.clients.map(c=>c.id)??[]);
  return Object.fromEntries(Object.entries(library?.metaAdsLinks??{}).filter(([id])=>ids.has(id)).map(([id,link])=>[id,publicMetaAdsLink(link)]));
}
async function linkOf(owner:string,clientId:string){
  const library=await ownedLibrary(owner);
  if(!library?.clients.some(c=>c.id===clientId))throw new MetaAdsError("Client not found in this account.",404);
  const link=library.metaAdsLinks?.[clientId];if(!link)throw new MetaAdsError("Connect this client's Meta Ads first.",409);
  return link;
}
export async function recordMetaAdsError(owner:string,clientId:string,message:string){
  await mutateMedia(owner,crypto.randomUUID(),data=>{const link=data.metaAdsLinks?.[clientId];if(link)link.lastError=message.slice(0,300);return data;}).catch(()=>undefined);
}

// ---------- sign-in ----------
const stateKey=()=>workspaceCryptoKey("meta-ads-oauth-state","vault");
export const newNonce=()=>randomBytes(24).toString("base64url");
/** Signed state naming the login, the client and a nonce also held in an httpOnly cookie, so a callback cannot be forged or replayed elsewhere. */
export function signState(owner:string,clientId:string,nonce:string){
  const body=Buffer.from(JSON.stringify({u:owner,c:clientId,n:nonce,e:Date.now()+10*60_000})).toString("base64url");
  return body+"."+createHmac("sha256",stateKey()).update(body).digest("base64url");
}
/** The client the sign-in was started for, or null when the state is not ours, expired, or from another login or browser. */
export function readState(state:string,owner:string,cookieNonce:string|undefined):string|null{
  const [body,sig]=state.split(".");if(!body||!sig||!cookieNonce)return null;
  const want=createHmac("sha256",stateKey()).update(body).digest(),got=Buffer.from(sig,"base64url");
  if(got.length!==want.length||!timingSafeEqual(got,want))return null;
  try{
    const s=JSON.parse(Buffer.from(body,"base64url").toString()) as {u:string;c:string;n:string;e:number};
    const a=Buffer.from(s.n),b=Buffer.from(cookieNonce);
    return s.u===owner&&s.e>Date.now()&&a.length===b.length&&timingSafeEqual(a,b)?s.c:null;
  }catch{return null;}
}
/** Permissions, assets and token type come from the Facebook Login for Business configuration, so no scope is sent. */
export function authUrl(redirectUri:string,state:string){
  const u=new URL(`https://www.facebook.com/${version()}/dialog/oauth`);
  Object.entries({client_id:appId(),redirect_uri:redirectUri,config_id:configId(),response_type:"code",override_default_response_type:"true",state}).forEach(([k,v])=>u.searchParams.set(k,v));
  return u.toString();
}

// ---------- Graph API ----------
type GraphError={error?:{message?:string;code?:number}};
function explain(body:GraphError,status:number):MetaAdsError{
  const code=body.error?.code;
  if(code===190||code===102)return new MetaAdsError("Meta access expired or was revoked. Connect Meta Ads again.",401);
  if(code===4||code===17||code===32||code===613||(code!==undefined&&code>=80000&&code<=80014))return new MetaAdsError("Meta's request limit was reached. Wait a few minutes and try again.",429);
  if(code===10||code===200||code===294||code===272)return new MetaAdsError("Meta did not allow access to this ad account. Connect again and select it, with permission to read ads.",403);
  return new MetaAdsError(body.error?.message?.slice(0,250)??"Meta did not complete the request.",status===404?404:502);
}
async function get<T>(path:string,params:Record<string,string>,token?:string):Promise<T>{
  const q=new URLSearchParams(params);if(token)q.set("appsecret_proof",createHmac("sha256",appSecret()).update(token).digest("hex"));
  let r:Response;
  try{r=await fetch(`${graph()}/${path}?${q}`,{headers:token?{Authorization:`Bearer ${token}`}:{},signal:AbortSignal.timeout(TIMEOUT),cache:"no-store",redirect:"error"});}
  catch{throw new MetaAdsError("Meta could not be reached. Try again.",502);}
  const body=await r.json().catch(()=>({})) as T&GraphError;
  if(!r.ok||body.error)throw explain(body,r.status);
  return body;
}
/** Every page of a list. Only the cursor is followed: Meta's own "next" links carry the access token. */
async function list<T>(path:string,params:Record<string,string>,token:string,pages=10):Promise<T[]>{
  const out:T[]=[];let after="";
  for(let i=0;i<pages;i++){
    const body=await get<{data?:T[];paging?:{next?:string;cursors?:{after?:string}}}>(path,{...params,...(after?{after}:{})},token);
    out.push(...(body.data??[]));after=body.paging?.next?body.paging.cursors?.after??"":"";if(!after)return out;
  }
  throw new MetaAdsError("Meta returned more rows than can be read at once. Choose a shorter period.",413);
}
const appToken=()=>`${appId()}|${appSecret()}`;
type TokenInfo={app_id?:string;is_valid?:boolean;type?:string;expires_at?:number;scopes?:string[]};

export async function finishMetaAds(owner:string,clientId:string,userId:string,code:string,redirectUri:string){
  let token=(await get<{access_token?:string}>("oauth/access_token",{client_id:appId(),client_secret:appSecret(),redirect_uri:redirectUri,code})).access_token;
  if(!token)throw new MetaAdsError("Meta did not accept the sign-in. Try again.",502);
  const inspect=async(t:string)=>(await get<{data?:TokenInfo}>("debug_token",{input_token:t},appToken())).data??{};
  let info=await inspect(token);
  if(!info.is_valid||info.app_id!==appId())throw new MetaAdsError("Meta did not accept the sign-in. Try again.",401);
  if(!info.scopes?.includes("ads_read")&&!info.scopes?.includes("ads_management"))throw new MetaAdsError("scope: Meta Ads reading was not granted.",403);
  // A configuration set to "User access token" returns one that lasts hours; exchange it for the 60-day kind.
  if(info.type==="USER"&&info.expires_at&&info.expires_at*1000-Date.now()<7*86400_000){
    const longer=(await get<{access_token?:string}>("oauth/access_token",{grant_type:"fb_exchange_token",client_id:appId(),client_secret:appSecret(),fb_exchange_token:token})).access_token;
    if(longer){token=longer;info=await inspect(token);}
  }
  const me=await get<{name?:string}>("me",{fields:"id,name"},token).catch(()=>({name:undefined}));
  const credential=sealSecret(owner,slot(clientId),JSON.stringify({token}));
  await mutateMedia(owner,crypto.randomUUID(),data=>{
    const client=data.clients.find(c=>c.id===clientId);if(!client)throw new MetaAdsError("Client not found in this account.",404);
    const previous=data.metaAdsLinks?.[clientId],account=(me.name??"Meta business").slice(0,200);
    data.metaAdsLinks={...data.metaAdsLinks,[clientId]:{account,connectedAt:new Date().toISOString(),connectedBy:userId,credential,...(info.expires_at?{expiresAt:new Date(info.expires_at*1000).toISOString()}:{}),adAccountId:previous?.adAccountId,campaignMap:previous?.campaignMap}};
    recordAudit(data,{actor:"human",actorId:userId,entity:"integration",clientId,action:"Connected Meta Ads",after:account,outcome:"Saved"});
    return data;
  });
}
const tokenOf=(owner:string,clientId:string,link:MetaAdsLink)=>(JSON.parse(openSecret(owner,slot(clientId),link.credential)) as {token:string}).token;
/** Forgets the token. The grant itself is left alone: the same person may have approved social posting for this app, and revoking would end that too. */
export async function disconnectMetaAds(owner:string,clientId:string,userId:string){
  await mutateMedia(owner,crypto.randomUUID(),data=>{
    const link=data.metaAdsLinks?.[clientId];if(!link)return data;
    delete data.metaAdsLinks![clientId];
    recordAudit(data,{actor:"human",actorId:userId,entity:"integration",clientId,action:"Disconnected Meta Ads",after:link.account,outcome:"Saved"});
    return data;
  });
}

// ---------- ads ----------
type AdAccount={account_id:string;name?:string;currency?:string};
export async function adAccounts(owner:string,clientId:string){
  const link=await linkOf(owner,clientId),rows=await list<AdAccount>("me/adaccounts",{fields:"account_id,name,currency",limit:"100"},tokenOf(owner,clientId,link));
  return rows.map(a=>({id:a.account_id,name:a.name??a.account_id,currency:a.currency??""}));
}
async function campaignsIn(token:string,adAccountId:string){
  const account=await get<AdAccount>(`act_${adAccountId}`,{fields:"account_id,name,currency"},token);
  const rows=await list<{id:string;name?:string;effective_status?:string}>(`act_${adAccountId}/campaigns`,{fields:"id,name,effective_status",limit:"200"},token);
  return {account:{id:adAccountId,name:account.name??"",currency:account.currency??""},campaigns:rows.map(c=>({id:c.id,name:c.name??c.id,status:(c.effective_status??"").replace(/_/g," ")}))};
}
export async function listMetaCampaigns(owner:string,clientId:string,adAccountId:string){
  const link=await linkOf(owner,clientId),result=await campaignsIn(tokenOf(owner,clientId,link),adAccountId);
  if(link.adAccountId!==adAccountId||link.lastError)await mutateMedia(owner,crypto.randomUUID(),data=>{const l=data.metaAdsLinks?.[clientId];if(l){l.adAccountId=adAccountId;delete l.lastError;}return data;});
  return result;
}
type Action={action_type:string;value:string};
type Insight={date_start?:string;spend?:string;impressions?:string;reach?:string;clicks?:string;actions?:Action[];action_values?:Action[]};
// Meta reports one purchase under several overlapping names; the first one present is used, never their sum.
const PURCHASE=["omni_purchase","purchase","offsite_conversion.fb_pixel_purchase"],LEAD=["lead","onsite_conversion.lead_grouped","offsite_conversion.fb_pixel_lead"];
const num=(v:unknown)=>v===undefined||v===null||v===""?0:Number(v);
/** Meta leaves out results with no activity. A type seen in the period counts as 0 on its quiet days; a type never seen stays unknown. */
function reader(rows:Insight[],field:"actions"|"action_values",names:string[]){
  const type=names.find(n=>rows.some(r=>r[field]?.some(a=>a.action_type===n)));
  return (r:Insight)=>type?num(r[field]?.find(a=>a.action_type===type)?.value):null;
}
/** Daily totals for one Meta campaign; saved like any other platform sync, replacing the same days. */
export async function syncMetaCampaign(owner:string,userId:string,input:{campaignId:string;clientId:string;adAccountId:string;metaCampaignId:string;start:string;end:string}){
  const token=tokenOf(owner,input.clientId,await linkOf(owner,input.clientId)),{account,campaigns}=await campaignsIn(token,input.adAccountId);
  if(account.currency&&account.currency!=="INR")throw new MetaAdsError(`This ad account reports in ${account.currency}. Performance stores INR values, so sync an INR account or import a converted CSV.`);
  const target=campaigns.find(c=>c.id===input.metaCampaignId);if(!target)throw new MetaAdsError("That campaign was not found in this ad account.",404);
  const rows=(await list<Insight>(`${target.id}/insights`,{level:"campaign",time_increment:"1",time_range:JSON.stringify({since:input.start,until:input.end}),fields:"spend,impressions,reach,clicks,actions,action_values",limit:"100"},token)).filter(r=>r.date_start);
  const leads=reader(rows,"actions",LEAD),conversions=reader(rows,"actions",PURCHASE),revenue=reader(rows,"action_values",PURCHASE),at=new Date().toISOString();
  await mutateMedia(owner,crypto.randomUUID(),data=>{
    const campaign=data.campaigns.find(c=>c.id===input.campaignId&&c.clientId===input.clientId),link=data.metaAdsLinks?.[input.clientId];
    if(!campaign)throw new MetaAdsError("Campaign not found for this client.",404);
    if(!link)throw new MetaAdsError("Connect this client's Meta Ads first.",409);
    const map=new Map((campaign.performanceRows??[]).map(r=>[r.id,r]));
    for(const r of rows){
      const id=createHash("sha256").update(`${input.campaignId}|Meta Ads|${r.date_start}|campaign`).digest("hex");
      map.set(id,{id,date:r.date_start!,platform:"Meta Ads",source:"Platform sync",importedAt:at,spend:num(r.spend),impressions:num(r.impressions),reach:r.reach===undefined?null:num(r.reach),clicks:num(r.clicks),leads:leads(r),conversions:conversions(r),revenue:revenue(r)} as MediaMetricRow);
    }
    if(map.size>10000)throw new MetaAdsError("A campaign supports up to 10,000 dated performance rows.",409);
    campaign.performanceRows=[...map.values()];campaign.adAccountId=input.adAccountId;campaign.updatedAt=at;
    link.adAccountId=input.adAccountId;link.campaignMap={...link.campaignMap,[input.campaignId]:{adAccountId:input.adAccountId,metaCampaignId:target.id,name:target.name}};link.lastSyncAt=at;delete link.lastError;
    recordAudit(data,{actor:"api",actorId:userId,entity:"campaign",entityId:input.campaignId,clientId:input.clientId,action:"Synced campaign metrics",sources:[`Meta Ads · ${input.adAccountId} · ${target.name} · ${input.start} to ${input.end}`],outcome:"Succeeded",after:`${rows.length} days received`,detail:campaign.name});
    return data;
  });
  return {days:rows.length,campaign:target.name};
}
