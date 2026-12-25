import {z} from "zod";
import {reportIdentity,sameOrigin} from "@/lib/auth/server";
import {boundedJSON,ownedLibrary} from "@/lib/outreachServer";
import {knowledgeAccess} from "@/lib/domain/clientKnowledge";
import {mediaDates} from "@/lib/domain/performance";
import {dbError} from "@/lib/db";
import {GoogleAdsError,accessibleCustomers,digits,disconnectGoogleAds,formatCustomerId,getGoogleAdsLink,googleAdsReady,listCampaigns,publicGoogleAdsLink,syncCampaign,updateGoogleAdsLink,validCustomerId} from "@/lib/googleAdsServer";

export const maxDuration=60;
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
const customer=z.string().max(20).refine(validCustomerId,"Enter a 10-digit customer ID like 123-456-7890.");
const action=z.discriminatedUnion("action",[
  z.object({action:z.literal("account"),customerId:customer,loginCustomerId:z.string().max(20).refine(v=>!v||validCustomerId(v),"Enter a 10-digit manager ID or leave it empty.").optional()}),
  z.object({action:z.literal("customers")}),
  z.object({action:z.literal("campaigns"),customerId:customer}),
  z.object({action:z.literal("sync"),campaignId:z.string().min(1).max(150),customerId:customer,googleCampaignId:z.string().regex(/^\d{1,20}$/),days:z.number().int().min(1).max(90)}),
  z.object({action:z.literal("disconnect")}),
]);

async function access(userId:string,write:boolean){
  const library=await ownedLibrary(userId);
  return !library||knowledgeAccess(library,userId,"integrations",write)||knowledgeAccess(library,userId,"performance",write);
}

export async function GET(req:Request){
  try{
    const user=await reportIdentity(req);
    if(!(await access(user.userId,false)))return reply({error:"Integration or performance access is required."},403);
    return reply({configured:googleAdsReady(),link:publicGoogleAdsLink(await getGoogleAdsLink(user.userId))});
  }catch(error){return dbError(error);}
}

export async function POST(req:Request){
  if(!sameOrigin(req))return reply({error:"Request origin is not allowed."},403);
  try{
    const user=await reportIdentity(req);
    if(!(await access(user.userId,true)))return reply({error:"Integration or performance write access is required."},403);
    const parsed=action.safeParse(await boundedJSON(req,10000).catch(()=>null));
    if(!parsed.success)return reply({error:parsed.error.issues[0]?.message??"Check the details and try again."},400);
    const input=parsed.data,link=await getGoogleAdsLink(user.userId);
    if(input.action==="disconnect"){await disconnectGoogleAds(user.userId);return reply({ok:true});}
    if(!link)return reply({error:"Connect Google Ads first."},409);
    if(input.action==="account"){
      await updateGoogleAdsLink(user.userId,l=>{l.customerId=formatCustomerId(input.customerId);l.loginCustomerId=input.loginCustomerId&&digits(input.loginCustomerId)?formatCustomerId(input.loginCustomerId):undefined;});
      return reply({link:publicGoogleAdsLink(await getGoogleAdsLink(user.userId))});
    }
    if(input.action==="customers")return reply({customers:await accessibleCustomers(user.userId,link)});
    if(input.action==="campaigns")return reply(await listCampaigns(user.userId,link,input.customerId));
    const {start,end}=mediaDates(input.days);
    try{
      const result=await syncCampaign(user.userId,{campaignId:input.campaignId,customerId:input.customerId,googleCampaignId:input.googleCampaignId,start,end});
      return reply({...result,start,end});
    }catch(error){
      if(error instanceof GoogleAdsError)await updateGoogleAdsLink(user.userId,l=>{l.lastError=error.message;}).catch(()=>undefined);
      throw error;
    }
  }catch(error){
    if(error instanceof GoogleAdsError)return reply({error:error.message},error.status);
    return dbError(error);
  }
}
