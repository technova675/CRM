import {NextResponse} from "next/server";
import {reportIdentity} from "@/lib/auth/server";
import {requestOrigin} from "@/lib/auth/origin";
import {mutateMedia} from "@/lib/mediaServer";
import {recordAudit} from "@/lib/auditServer";
import {GoogleAdsError,finishGoogleAds,getGoogleAdsLink,verifyState} from "@/lib/googleAdsServer";

/** Google returns here. The state must be ours, unexpired, for this workspace and this browser; only then is the code exchanged. */
export async function GET(req:Request){
  const origin=requestOrigin(req);
  const back=(status:string)=>{const r=NextResponse.redirect(new URL(`/performance?google_ads=${status}`,origin));r.cookies.delete({name:"gads_oauth_nonce",path:"/api/integrations/google-ads"});r.headers.set("Cache-Control","private, no-store");return r;};
  try{
    const user=await reportIdentity(req),url=new URL(req.url),code=url.searchParams.get("code"),state=url.searchParams.get("state")??"";
    const nonce=req.headers.get("cookie")?.match(/(?:^|;\s*)gads_oauth_nonce=([^;]+)/)?.[1];
    if(url.searchParams.get("error"))return back("denied");
    if(!code||!verifyState(state,user.userId,nonce))return back("invalid");
    await finishGoogleAds(user.userId,code,origin+"/api/integrations/google-ads/callback");
    const link=await getGoogleAdsLink(user.userId);
    await mutateMedia(user.userId,crypto.randomUUID(),data=>{recordAudit(data,{actor:"human",actorId:user.userId,entity:"integration",action:"Connected Google Ads",after:link?.account??"",outcome:"Saved"});return data;}).catch(()=>undefined);
    return back("connected");
  }catch(error){
    console.error("[google-ads] callback",error instanceof Error?error.message:error);
    return back(error instanceof GoogleAdsError&&error.message.includes("offline")?"no-offline":error instanceof GoogleAdsError&&error.message.includes("Tick")?"no-scope":"failed");
  }
}
