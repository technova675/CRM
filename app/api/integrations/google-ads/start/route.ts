import {NextResponse} from "next/server";
import {reportIdentity} from "@/lib/auth/server";
import {requestOrigin} from "@/lib/auth/origin";
import {dbError} from "@/lib/db";
import {authUrl,googleAdsReady,newNonce,signState} from "@/lib/googleAdsServer";

/** Sends the signed-in user to Google's consent screen for Google Ads access (scope adwords). */
export async function GET(req:Request){
  try{
    const user=await reportIdentity(req),origin=requestOrigin(req);
    if(!googleAdsReady())return NextResponse.redirect(new URL("/performance?google_ads=not-configured",origin));
    const nonce=newNonce(),res=NextResponse.redirect(authUrl(origin+"/api/integrations/google-ads/callback",signState(user.userId,nonce)));
    res.cookies.set("gads_oauth_nonce",nonce,{httpOnly:true,sameSite:"lax",secure:origin.startsWith("https:"),path:"/api/integrations/google-ads",maxAge:600});
    res.headers.set("Cache-Control","private, no-store");
    return res;
  }catch(error){return dbError(error);}
}
