import "server-only";
import {createHash,createHmac,randomBytes,timingSafeEqual} from "node:crypto";
import {ownedLibrary} from "./outreachServer";
import {mutateMedia} from "./mediaServer";
import {openSecret,sealSecret,vaultConfigured,workspaceCryptoKey,type SealedCredential} from "./workspaceVault";
import {recordAudit} from "./auditServer";
import type {MediaMetricRow} from "./types";

/** Official Google Ads API over REST. Access is granted to the Google Cloud project that owns the OAuth client; developer tokens were retired in September 2026. One Google sign-in per workspace; the refresh token is sealed and never leaves the server. */
export class GoogleAdsError extends Error{constructor(message:string,public status=400){super(message);}}

export type GoogleAdsLink={
  account:string;connectedAt:string;credential:SealedCredential;
  customerId?:string;loginCustomerId?:string;
  /** Adbibe campaign id → the Google Ads campaign it syncs from. */
  campaignMap?:Record<string,{customerId:string;googleCampaignId:string;name:string}>;
  lastSyncAt?:string;lastError?:string;
};
export type PublicGoogleAdsLink=Omit<GoogleAdsLink,"credential">;

const TIMEOUT=20000;
const SLOT="google-ads";
const SCOPE="https://www.googleapis.com/auth/adwords";
const clientId=()=>process.env.GOOGLE_ADS_CLIENT_ID??"";
const clientSecret=()=>process.env.GOOGLE_ADS_CLIENT_SECRET??"";
const apiVersion=()=>/^v\d+$/.test(process.env.GOOGLE_ADS_API_VERSION??"")?process.env.GOOGLE_ADS_API_VERSION!:"v26";
export const googleAdsReady=()=>!!clientId()&&!!clientSecret()&&vaultConfigured();
export const digits=(value:string)=>value.replace(/\D/g,"");
export const validCustomerId=(value:string)=>/^\d{10}$/.test(digits(value));
export const formatCustomerId=(value:string)=>{const d=digits(value);return d.length===10?`${d.slice(0,3)}-${d.slice(3,6)}-${d.slice(6)}`:value;};

// ---------- storage ----------
export async function getGoogleAdsLink(owner:string){return (await ownedLibrary(owner))?.googleAdsLink;}
export function publicGoogleAdsLink(link?:GoogleAdsLink):PublicGoogleAdsLink|null{
  if(!link)return null;const {credential,...visible}=link;void credential;return visible;
}
export async function updateGoogleAdsLink(owner:string,change:(link:GoogleAdsLink)=>void){
  await mutateMedia(owner,crypto.randomUUID(),data=>{if(!data.googleAdsLink)throw new GoogleAdsError("Connect Google Ads first.",409);change(data.googleAdsLink);return data;});
}

// ---------- OAuth ----------
/** Signed state naming the workspace and a nonce also held in an httpOnly cookie, so a callback cannot be forged or replayed. */
export function signState(owner:string,nonce:string){
  const body=Buffer.from(JSON.stringify({u:owner,n:nonce,e:Date.now()+10*60_000})).toString("base64url");
  return body+"."+createHmac("sha256",workspaceCryptoKey("google-ads-oauth-state","vault")).update(body).digest("base64url");
}
export function verifyState(state:string,owner:string,cookieNonce:string|undefined){
  const [body,sig]=state.split(".");if(!body||!sig||!cookieNonce)return false;
  const want=createHmac("sha256",workspaceCryptoKey("google-ads-oauth-state","vault")).update(body).digest(),got=Buffer.from(sig,"base64url");
  if(got.length!==want.length||!timingSafeEqual(got,want))return false;
  try{
    const s=JSON.parse(Buffer.from(body,"base64url").toString()) as {u:string;n:string;e:number};
    const a=Buffer.from(s.n),b=Buffer.from(cookieNonce);
    return s.u===owner&&s.e>Date.now()&&a.length===b.length&&timingSafeEqual(a,b);
  }catch{return false;}
}
export const newNonce=()=>randomBytes(24).toString("base64url");
export function authUrl(redirectUri:string,state:string){
  const u=new URL("https://accounts.google.com/o/oauth2/v2/auth");
  Object.entries({client_id:clientId(),redirect_uri:redirectUri,response_type:"code",scope:`openid email ${SCOPE}`,access_type:"offline",prompt:"consent",include_granted_scopes:"true",state}).forEach(([k,v])=>u.searchParams.set(k,v));
  return u.toString();
}
async function token(params:Record<string,string>){
  const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:clientId(),client_secret:clientSecret(),...params}),signal:AbortSignal.timeout(TIMEOUT),cache:"no-store"});
  const body=await r.json().catch(()=>({})) as {access_token?:string;refresh_token?:string;expires_in?:number;scope?:string;error?:string};
  if(!r.ok||!body.access_token)throw new GoogleAdsError(body.error==="invalid_grant"?"Google access was revoked or expired. Connect Google Ads again.":"Google did not accept the sign-in. Try again.",r.status===400?401:502);
  return body;
}
/** Keyed by the sealed sign-in as well as the workspace, so another server instance never reuses a token from a previous Google account. */
const accessCache=new Map<string,{token:string;until:number}>();
const cacheKey=(owner:string,credential:SealedCredential)=>`${owner}|${credential.nonce}`;
export async function finishGoogleAds(owner:string,code:string,redirectUri:string){
  const t=await token({code,grant_type:"authorization_code",redirect_uri:redirectUri});
  if(!t.refresh_token)throw new GoogleAdsError("Google did not grant offline access. Remove Adbibe OS from your Google account's third-party access and connect again.");
  if(!t.scope?.includes(SCOPE))throw new GoogleAdsError("Google Ads access was not granted. Tick the Google Ads permission when Google asks.");
  const me=await fetch("https://openidconnect.googleapis.com/v1/userinfo",{headers:{Authorization:`Bearer ${t.access_token}`},signal:AbortSignal.timeout(TIMEOUT)}).then(r=>r.json()).catch(()=>({})) as {email?:string};
  const credential=sealSecret(owner,SLOT,JSON.stringify({refreshToken:t.refresh_token}));
  await mutateMedia(owner,crypto.randomUUID(),data=>{
    const previous=data.googleAdsLink;
    data.googleAdsLink={account:me.email??"Google account",connectedAt:new Date().toISOString(),credential,customerId:previous?.customerId,loginCustomerId:previous?.loginCustomerId,campaignMap:previous?.campaignMap};
    return data;
  });
  accessCache.set(cacheKey(owner,credential),{token:t.access_token!,until:Date.now()+((t.expires_in??3600)-60)*1000});
}
async function accessToken(owner:string,link:GoogleAdsLink){
  const cached=cacheKey(owner,link.credential),hit=accessCache.get(cached);if(hit&&hit.until>Date.now())return hit.token;
  const {refreshToken}=JSON.parse(openSecret(owner,SLOT,link.credential)) as {refreshToken:string};
  const t=await token({grant_type:"refresh_token",refresh_token:refreshToken});
  accessCache.set(cached,{token:t.access_token!,until:Date.now()+((t.expires_in??3600)-60)*1000});
  return t.access_token!;
}
export async function disconnectGoogleAds(owner:string){
  const link=await getGoogleAdsLink(owner);if(!link)return;
  try{
    const {refreshToken}=JSON.parse(openSecret(owner,SLOT,link.credential)) as {refreshToken:string};
    await fetch("https://oauth2.googleapis.com/revoke",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({token:refreshToken}),signal:AbortSignal.timeout(TIMEOUT)}).catch(()=>undefined);
  }catch{/* an unreadable credential is removed anyway */}
  accessCache.delete(cacheKey(owner,link.credential));
  await mutateMedia(owner,crypto.randomUUID(),data=>{delete data.googleAdsLink;return data;});
}

// ---------- Google Ads API ----------
type ApiError={error?:{message?:string;status?:string;details?:{errors?:{message?:string;errorCode?:Record<string,string>}[]}[]}};
function explain(body:ApiError,status:number){
  const detail=body.error?.details?.flatMap(d=>d.errors??[])[0],code=detail?.errorCode?Object.values(detail.errorCode)[0]:"";
  if(code==="CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION"||code==="DEVELOPER_TOKEN_NOT_APPROVED")return "Your Google Cloud project can only read test ad accounts. Apply for Explorer access on the Google Ads API Overview page in Google Cloud Console.";
  if(code==="USER_PERMISSION_DENIED")return "The connected Google user cannot open this ad account. If it is managed by a Manager (MCC) account, add the manager ID, or connect a Google user with access.";
  if(code==="CUSTOMER_NOT_ENABLED")return "This Google Ads account is not enabled (cancelled or not set up).";
  if(status===401)return "Google access expired or was revoked. Connect Google Ads again.";
  return detail?.message??body.error?.message??"Google Ads did not complete the request.";
}
async function api(owner:string,link:GoogleAdsLink,path:string,init:{method?:string;body?:unknown;loginCustomerId?:string}={}){
  const headers:Record<string,string>={Authorization:`Bearer ${await accessToken(owner,link)}`,"Content-Type":"application/json"};
  const login=digits(init.loginCustomerId??link.loginCustomerId??process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID??"");
  if(login)headers["login-customer-id"]=login;
  const r=await fetch(`https://googleads.googleapis.com/${apiVersion()}/${path}`,{method:init.method??"GET",headers,body:init.body?JSON.stringify(init.body):undefined,signal:AbortSignal.timeout(TIMEOUT),cache:"no-store",redirect:"error"});
  const body=await r.json().catch(()=>({}));
  if(!r.ok)throw new GoogleAdsError(explain(body as ApiError,r.status),r.status===401?401:r.status===403?403:502);
  return body;
}
async function search(owner:string,link:GoogleAdsLink,customerId:string,query:string){
  const rows:Record<string,unknown>[]=[];let pageToken:string|undefined;
  for(let page=0;page<20;page++){
    const body=await api(owner,link,`customers/${digits(customerId)}/googleAds:search`,{method:"POST",body:{query,...(pageToken?{pageToken}:{})}}) as {results?:Record<string,unknown>[];nextPageToken?:string};
    rows.push(...(body.results??[]));pageToken=body.nextPageToken;if(!pageToken)break;
  }
  return rows;
}
export async function accessibleCustomers(owner:string,link:GoogleAdsLink){
  const body=await api(owner,link,"customers:listAccessibleCustomers") as {resourceNames?:string[]};
  return (body.resourceNames??[]).map(name=>formatCustomerId(name.split("/")[1]??""));
}
export async function listCampaigns(owner:string,link:GoogleAdsLink,customerId:string){
  const [account]=await search(owner,link,customerId,"SELECT customer.descriptive_name, customer.currency_code FROM customer LIMIT 1") as {customer?:{descriptiveName?:string;currencyCode?:string}}[];
  const rows=await search(owner,link,customerId,"SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type FROM campaign WHERE campaign.status != 'REMOVED' ORDER BY campaign.name LIMIT 500") as {campaign?:{id?:string;name?:string;status?:string;advertisingChannelType?:string}}[];
  return {
    account:{name:account?.customer?.descriptiveName??"",currency:account?.customer?.currencyCode??""},
    campaigns:rows.map(r=>({id:String(r.campaign?.id??""),name:r.campaign?.name??"",status:r.campaign?.status??"",channel:r.campaign?.advertisingChannelType??""})).filter(c=>c.id),
  };
}
const num=(v:unknown)=>v===undefined||v===null||v===""?0:Number(v);
/** Daily campaign totals for one Google Ads campaign; saved like any other platform sync, replacing the same days. */
export async function syncCampaign(owner:string,input:{campaignId:string;customerId:string;googleCampaignId:string;start:string;end:string}){
  const link=await getGoogleAdsLink(owner);if(!link)throw new GoogleAdsError("Connect Google Ads first.",409);
  if(!/^\d+$/.test(input.googleCampaignId))throw new GoogleAdsError("Choose a Google Ads campaign.");
  const {account,campaigns}=await listCampaigns(owner,link,input.customerId);
  if(account.currency&&account.currency!=="INR")throw new GoogleAdsError(`This ad account reports in ${account.currency}. Performance stores INR values, so sync an INR account or import a converted CSV.`);
  const target=campaigns.find(c=>c.id===input.googleCampaignId);if(!target)throw new GoogleAdsError("That campaign was not found in this ad account.",404);
  const rows=await search(owner,link,input.customerId,`SELECT segments.date, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value FROM campaign WHERE campaign.id = ${input.googleCampaignId} AND segments.date BETWEEN '${input.start}' AND '${input.end}'`) as {segments?:{date?:string};metrics?:{costMicros?:string;impressions?:string;clicks?:string;conversions?:number;conversionsValue?:number}}[];
  const at=new Date().toISOString();
  const metrics=rows.filter(r=>r.segments?.date).map(r=>({date:r.segments!.date!,spend:Math.round(num(r.metrics?.costMicros)/10_000)/100,impressions:num(r.metrics?.impressions),reach:null,clicks:num(r.metrics?.clicks),leads:null,conversions:num(r.metrics?.conversions),revenue:num(r.metrics?.conversionsValue)}));
  await mutateMedia(owner,crypto.randomUUID(),data=>{
    const campaign=data.campaigns.find(c=>c.id===input.campaignId);if(!campaign)throw new GoogleAdsError("Campaign not found in this account.",404);
    const map=new Map((campaign.performanceRows??[]).map(r=>[r.id,r]));
    for(const row of metrics){
      const id=createHash("sha256").update(`${input.campaignId}|Google Ads|${row.date}|campaign`).digest("hex");
      map.set(id,{...row,id,platform:"Google Ads",source:"Platform sync",importedAt:at} as MediaMetricRow);
    }
    if(map.size>10000)throw new GoogleAdsError("A campaign supports up to 10,000 dated performance rows.",409);
    campaign.performanceRows=[...map.values()];campaign.adAccountId=formatCustomerId(input.customerId);campaign.updatedAt=at;
    if(data.googleAdsLink){data.googleAdsLink.campaignMap={...data.googleAdsLink.campaignMap,[input.campaignId]:{customerId:formatCustomerId(input.customerId),googleCampaignId:input.googleCampaignId,name:target.name}};data.googleAdsLink.lastSyncAt=at;delete data.googleAdsLink.lastError;}
    recordAudit(data,{actor:"api",actorId:owner,entity:"campaign",entityId:input.campaignId,clientId:campaign.clientId,action:"Synced campaign metrics",sources:[`Google Ads · ${formatCustomerId(input.customerId)} · ${target.name} · ${input.start} to ${input.end}`],outcome:"Succeeded",after:`${metrics.length} days received`,detail:campaign.name});
    return data;
  });
  return {days:metrics.length,campaign:target.name};
}
