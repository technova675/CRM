import type { Activity, Conversation, CustomFieldDef, Deal, Lead, Message, SavedView, TeamMember, OutreachCampaign, OutreachTemplate, Sequence, Suppression } from "../types";
import { DEFAULT_SEQUENCE } from "../ai/outreach";
import {DEFAULT_ONBOARDING_TEMPLATES,type OnboardingLibrary} from "./pipeline";
import type {OnboardingTemplate,Meeting} from "../types";

export interface CRMLibrary extends OnboardingLibrary {
  indiaCommerce?: import("./indiaCommerce").IndiaCommerceState;
  aiVisibility?: import("./aiVisibility").VisibilityState;
  socialStudio?: import("./socialStudio").SocialStudioState;
  /** External calendar connection per login; holds sealed credentials, so it never leaves the server. */
  calendarLinks?: Record<string, import("./calendar").CalendarLink>;
  /** Server-owned: the workspace's Google Ads sign-in (sealed refresh token) and campaign mapping. */
  googleAdsLink?: import("../googleAdsServer").GoogleAdsLink;
  /** Server-owned: each client's Meta Ads connection (sealed token) and campaign mapping. */
  metaAdsLinks?: Record<string, import("../metaAdsServer").MetaAdsLink>;
  /** Server-owned: connected social accounts per client and network, tokens sealed. */
  socialConnections?: Record<string, import("../social/connections").StoredConnection>;
  /** Server-owned: a Meta sign-in waiting for the team to pick which Facebook Page to use. */
  socialPending?: Record<string, import("../social/connections").PendingPages>;
  credentialVault?: Partial<Record<import("../workspaceVault").VaultSlot,import("../workspaceVault").SealedCredential>>;
  workspaceApiKeys?: {id:string;name:string;prefix:string;hash:string;createdAt:string;revokedAt?:string}[];
  staffInvites?: {memberId:string;hash:string;expiresAt:string}[];
  tenantProfile?: import("./tenant").TenantProfile;
  tenantMeter?: import("./tenant").TenantMeter;
  auditEvents?: import("../types").Activity[];
  aiApprovalPolicy?: import("./approvalPolicy").ApprovalPolicy;
  integrationRuns?: import("./integrationRuns").IntegrationRun[];
  notificationPrefs?: import("../types").NotificationPrefs;
  readNotificationIds?: string[];
  /** Absent in libraries saved before these were synced from the browser (see browserData.ts). */
  videos?: import("../types").VideoProject[];
  threads?: import("../types").CommandThread[];
  aiTasks?: import("../types").AITask[];
  notifications?: import("../types").Notification[];
  analyticsViews?: import("../types").SavedExploreView[];
  scoringCriteria?: import("../types").ScoringCriterion[];
  qualifyThreshold?: number;
  permissionOverrides: import("../permissions").PermissionOverrides;
  expenses: import("../types").Expense[];
  timeEntries: import("./teamTime").TimeEntry[];
  creativeReviews?: import("./creativeReviews").CreativeReview[];
  clientReporting?: import("./clientReporting").ClientReporting;
  analyticsFeeds:import("./analyticsEngine").AnalyticsFeed[];
  marketingAutomations:import("./marketingAutomation").MarketingWorkflow[];
  concepts:import("../types").CreativeConcept[];
  leads: Lead[]; deals: Deal[]; conversations: Conversation[]; messages: Message[];
  activities: Activity[]; team: TeamMember[]; savedViews: SavedView[]; customFields: CustomFieldDef[];
  outreach: OutreachCampaign[]; sequences: Sequence[]; suppressions: Suppression[]; outreachTemplates: OutreachTemplate[];
  onboardingTemplates:OnboardingTemplate[];meetings:Meeting[];
  strategies:import("../types").StrategyDoc[];proposalPriceBook:import("../ai/proposal").PriceBookEntry[];
  campaigns:import("../types").Campaign[];invoices:import("../types").Invoice[];ads:import("../types").AdRow[];creatives:import("../types").Creative[];socialPosts:import("../types").SocialPost[];seoProjects:import("../types").SeoProject[];influencers:import("../types").Influencer[];engagements:import("../types").InfluencerEngagement[];assets:import("../types").Asset[];reports:import("../types").GeneratedReport[];recommendations:import("../types").Recommendation[];reportSchedules:import("../types").ReportSchedule[];
}
export function emptyCRMLibrary(user: { id: string; email: string }): CRMLibrary {
  return { tenantProfile:{name:user.email.split("@")[0]||"My workspace",billingEmail:user.email,createdAt:new Date().toISOString(),basePlan:"Starter"},permissionOverrides:{},timeEntries:[],expenses:[],analyticsFeeds:[],marketingAutomations:[],leads: [], deals: [], conversations: [], messages: [], activities: [], savedViews: [], customFields: [], outreach: [], sequences: [structuredClone(DEFAULT_SEQUENCE)], suppressions: [], outreachTemplates: [],clients:[],tasks:[],projects:[],knowledge:[],approvals:[],proposals:[],meetings:[],onboardingTemplates:structuredClone(DEFAULT_ONBOARDING_TEMPLATES),
    concepts:[],campaigns:[],invoices:[],ads:[],creatives:[],socialPosts:[],seoProjects:[],influencers:[],engagements:[],assets:[],reports:[],recommendations:[],reportSchedules:[],strategies:[],proposalPriceBook:[],team: [{ id: user.id, name: user.email.split("@")[0]||"Owner", email: user.email, role: "admin", avatarColor: "#6846d6", status: "active" }] };
}
