import {z} from "zod";
import {reportIdentity,sameOrigin} from "@/lib/auth/server";
import {boundedJSON,ownedLibrary} from "@/lib/outreachServer";
import {knowledgeAccess} from "@/lib/domain/clientKnowledge";
import {mediaDates} from "@/lib/domain/performance";
import {dbError} from "@/lib/db";
import {MetaAdsError,adAccounts,disconnectMetaAds,listMetaCampaigns,metaAdsReady,publicMetaAdsLinks,recordMetaAdsError,syncMetaCampaign} from "@/lib/metaAdsServer";

export const maxDuration=60;
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
const clientId=z.string().min(1).max(150),metaId=z.string().regex(/^\d{1,25}$/);
const action=z.discriminatedUnion("action",[
  z.object({action:z.literal("accounts"),clientId}),
  z.object({action:z.literal("campaigns"),clientId,adAccountId:metaId}),
  z.object({action:z.literal("sync"),clientId,campaignId:z.string().min(1).max(150),adAccountId:metaId,metaCampaignId:metaId,days:z.number().int().min(1).max(90)}),
  z.object({action:z.literal("disconnect"),clientId}),
]);

/** Each client's Meta Ads connection, never its token. */
export async function GET(req:Request){
  try{
    const user=await reportIdentity(req),library=await ownedLibrary(user.userId);
    if(library&&!knowledgeAccess(library,user.userId,"integrations")&&!knowledgeAccess(library,user.userId,"performance"))return reply({error:"Integration or performance access is required."},403);
    return reply({configured:metaAdsReady(),links:publicMetaAdsLinks(library)});
  }catch(error){return dbError(error);}
}

export async function POST(req:Request){
  if(!sameOrigin(req))return reply({error:"Request origin is not allowed."},403);
  try{
    const user=await reportIdentity(req),library=await ownedLibrary(user.userId);
    if(!library||(!knowledgeAccess(library,user.userId,"integrations",true)&&!knowledgeAccess(library,user.userId,"performance",true)))return reply({error:"Integration or performance write access is required."},403);
    const parsed=action.safeParse(await boundedJSON(req,10000).catch(()=>null));
    if(!parsed.success)return reply({error:"Check the details and try again."},400);
    const input=parsed.data;
    if(input.action==="disconnect"){await disconnectMetaAds(user.userId,input.clientId,user.userId);return reply({ok:true});}
    try{
      if(input.action==="accounts")return reply({accounts:await adAccounts(user.userId,input.clientId)});
      if(input.action==="campaigns")return reply(await listMetaCampaigns(user.userId,input.clientId,input.adAccountId));
      const {start,end}=mediaDates(input.days);
      return reply({...await syncMetaCampaign(user.userId,user.userId,{...input,start,end}),start,end});
    }catch(error){
      if(error instanceof MetaAdsError&&(input.action==="sync"||error.status===401))await recordMetaAdsError(user.userId,input.clientId,error.message);
      throw error;
    }
  }catch(error){
    if(error instanceof MetaAdsError)return reply({error:error.message},error.status);
    return dbError(error);
  }
}
