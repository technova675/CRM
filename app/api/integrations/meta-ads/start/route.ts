import {NextResponse} from "next/server";
import {reportIdentity} from "@/lib/auth/server";
import {requestOrigin} from "@/lib/auth/origin";
import {dbError} from "@/lib/db";
import {knowledgeAccess} from "@/lib/domain/clientKnowledge";
import {ownedLibrary} from "@/lib/outreachServer";
import {authUrl,metaAdsReady,newNonce,signState} from "@/lib/metaAdsServer";

/** Sends the signed-in user to Meta's approval screen to connect one client's ad accounts. */
export async function GET(req:Request){
  try{
    const user=await reportIdentity(req),origin=requestOrigin(req),clientId=new URL(req.url).searchParams.get("clientId")??"";
    const back=(status:string)=>NextResponse.redirect(new URL(`/performance?meta_ads=${status}`,origin));
    if(!metaAdsReady())return back("not-configured");
    const library=await ownedLibrary(user.userId);
    if(!library?.clients.some(c=>c.id===clientId))return back("no-client");
    if(!knowledgeAccess(library,user.userId,"integrations",true)&&!knowledgeAccess(library,user.userId,"performance",true))return back("no-access");
    const nonce=newNonce(),res=NextResponse.redirect(authUrl(origin+"/api/integrations/meta-ads/callback",signState(user.userId,clientId,nonce)));
    res.cookies.set("meta_ads_oauth_nonce",nonce,{httpOnly:true,sameSite:"lax",secure:origin.startsWith("https:"),path:"/api/integrations/meta-ads",maxAge:600});
    res.headers.set("Cache-Control","private, no-store");
    return res;
  }catch(error){return dbError(error);}
}
