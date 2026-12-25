import {NextResponse} from "next/server";
import {reportIdentity} from "@/lib/auth/server";
import {requestOrigin} from "@/lib/auth/origin";
import {knowledgeAccess} from "@/lib/domain/clientKnowledge";
import {ownedLibrary} from "@/lib/outreachServer";
import {MetaAdsError,finishMetaAds,readState} from "@/lib/metaAdsServer";

/** Meta returns here. The state must be ours, unexpired, for this login and this browser; only then is the code exchanged. */
export async function GET(req:Request){
  const origin=requestOrigin(req);
  const back=(status:string,clientId="")=>{const r=NextResponse.redirect(new URL(`/performance?meta_ads=${status}${clientId?`&client=${encodeURIComponent(clientId)}`:""}`,origin));r.cookies.delete({name:"meta_ads_oauth_nonce",path:"/api/integrations/meta-ads"});r.headers.set("Cache-Control","private, no-store");return r;};
  try{
    const user=await reportIdentity(req),url=new URL(req.url),code=url.searchParams.get("code");
    if(url.searchParams.get("error"))return back("denied");
    const nonce=req.headers.get("cookie")?.match(/(?:^|;\s*)meta_ads_oauth_nonce=([^;]+)/)?.[1];
    const clientId=readState(url.searchParams.get("state")??"",user.userId,nonce);
    if(!code||!clientId)return back("invalid");
    const library=await ownedLibrary(user.userId);
    if(!library||(!knowledgeAccess(library,user.userId,"integrations",true)&&!knowledgeAccess(library,user.userId,"performance",true)))return back("no-access");
    await finishMetaAds(user.userId,clientId,user.userId,code,origin+"/api/integrations/meta-ads/callback");
    return back("connected",clientId);
  }catch(error){
    console.error("[meta-ads] callback",error instanceof Error?error.message:error);
    return back(error instanceof MetaAdsError&&error.message.startsWith("scope:")?"no-scope":"failed");
  }
}
