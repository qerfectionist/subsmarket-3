import type { components } from "./api/openapi";

type Schema = components["schemas"];

export type User = Schema["UserOut"];

export type MeResponse = Schema["MeResponse"];

export type PublicProfile = Schema["PublicProfileOut"];
export type ProfileMeritBadge = Schema["ProfileMeritBadgeOut"];
export type ProfileTrack = Schema["ProfileTrackOut"];
export type ProfileTrackStatRow = Schema["ProfileTrackStatRowOut"];
export type ProfileBioUpdate = Schema["ProfileBioUpdate"];
export type ProfileRatingCreate = Schema["ProfileRatingCreate"];
export type PendingRatingDeal = Schema["PendingRatingDealOut"];
export type PendingRatingPrompt = {
  deal_kind: "family_member" | "marketplace_gb" | "marketplace_account";
  deal_id: string;
  family_id?: string | null;
  ratee_public_name: string;
  title: string;
  service_slug: string;
  family_type?: "subscription" | "tariff" | null;
};
export type ProfileFamilyOffer = Schema["ProfileFamilyOfferOut"];
export type ProfileGigabytesOffer = Schema["ProfileGigabytesOfferOut"];
export type ProfileAccountOffer = Schema["ProfileAccountOfferOut"];

export type FamilyType = "subscription" | "tariff";

export type FamilyPeriod = "monthly" | "yearly";

export type PaymentBank = "kaspi" | "halyk" | "freedom" | "jusan";

export type FamilyMemberRemovalReason =
  | "no_payment"
  | "no_response"
  | "access_issue"
  | "mutual_agreement"
  | "other";

export type CursorPage<T> = {
  items: T[];
  next_cursor: string | null;
};

export type PublicOwner = Schema["PublicOwner"];

export type FamilyService = Omit<Schema["FamilyServiceOut"], "family_type" | "supported_periods"> & {
  family_type: FamilyType;
  supported_periods: FamilyPeriod[];
};

export type Family = Omit<Schema["FamilyOut"], "family_type" | "period"> & {
  family_type: FamilyType;
  period: FamilyPeriod;
  price_updated_at?: string | null;
};

export type FamilyCreate = Schema["FamilyCreate"] & {
  whatsapp_chat_url?: string | null;
  telegram_chat_token?: string | null;
};

export type PendingFamilyChat = {
  token: string;
  status: "pending" | "connected";
  connect_url: string;
  invite_url?: string | null;
};

export type FamilyCreateResult = {
  family: Family;
  invite?: FamilyInvite | null;
  chat?: FamilyChat | null;
};

export type FamilyInvite = Omit<Schema["FamilyInviteOut"], "status"> & {
  status: "active" | "revoked";
};

export type PaymentProof = Schema["PaymentProofOut"];
export type PaymentProofUploadCreate = Schema["PaymentProofUploadCreate"];

export type RequestUser = Schema["RequestUserOut"] & {
  public_name?: string | null;
};

export type FamilyRequest = Omit<Schema["FamilyRequestOut"], "family_type"> & {
  family_type: FamilyType;
  member_share_kzt?: number | null;
  price_kzt?: number | null;
};

export type OwnerFamilyRequest = FamilyRequest & {
  candidate: RequestUser;
};

export type FamilyMember = Omit<
  Schema["FamilyMemberOut"],
  "role" | "removal_reason" | "user"
> & {
  user: RequestUser;
  role: "owner" | "member";
  removal_reason: FamilyMemberRemovalReason | null;
};

export type FamilyPayment = Omit<Schema["FamilyPaymentOut"], "period"> & {
  period: FamilyPeriod;
};

export type FamilyMemberPayments = {
  member_id: string;
  payments: FamilyPayment[];
};

export type PaymentRequisite = Schema["PaymentRequisiteOut"];

export type AccessConfirmationResult = {
  member: FamilyMember;
  payment: FamilyPayment;
  payment_requisite: PaymentRequisite;
};

export type PaymentConfirmationResult = {
  member: FamilyMember;
  payment: FamilyPayment;
};

export type FamilyChat = Schema["FamilyChatOut"];
export type FamilyChatKind = FamilyChat["kind"];

export type MyFamily = {
  family: Family;
  membership: FamilyMember;
  payments: FamilyPayment[];
  pending_requests_count: number;
  chat?: FamilyChat | null;
};

export type FamilyView = {
  family: Family;
  owner_username: string | null;
  my_membership: FamilyMember | null;
  my_request: FamilyRequest | null;
  my_payments: FamilyPayment[];
  can_request: boolean;
  join?: FamilyJoinInfo;
};

export type FamilyJoinInfo = Schema["FamilyJoinInfoOut"];
export type FamilyRequestCreate = Schema["FamilyRequestCreate"];
export type JoinContactKind = NonNullable<FamilyJoinInfo["contact_kind"]>;

export type FamilyAuditLog = Schema["FamilyAuditLogOut"];

export type OwnerFamilyDetails = {
  requests: OwnerFamilyRequest[];
  members: FamilyMember[];
  paymentsByMemberId: Record<string, FamilyPayment[]>;
};

export type MarketplaceOperator = Schema["MarketplaceOperatorOut"];
export type MarketplaceListing = Schema["MarketplaceListingOut"];
export type MarketplaceListingCreate = Schema["MarketplaceListingCreate"];
export type MarketplaceListingUpdate = Schema["MarketplaceListingUpdate"];
export type MarketplaceListingRequest = Schema["MarketplaceListingRequestOut"] & {
  expires_at?: string | null;
};
export type MarketplaceActionSummary = Schema["MarketplaceActionSummaryOut"];
export type MarketplacePriceInsight = Schema["MarketplacePriceInsightOut"];
export type MarketplaceRequestRole = "buyer" | "seller";
export type MarketplaceSort =
  | "recent"
  | "price_asc"
  | "price_desc";
export type AccountService = Schema["AccountServiceOut"];
export type AccountPlan = Schema["AccountPlanOut"];
export type AccountDelivery = AccountListingCreate["delivery"];
export type AccountListing = Schema["AccountListingOut"];
export type AccountListingCreate = Schema["AccountListingCreate"];
export type AccountListingUpdate = Schema["AccountListingUpdate"];
export type AccountRequest = Schema["AccountRequestOut"] & {
  expires_at?: string | null;
};
