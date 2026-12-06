import { typedIdentity } from "./typed";
import type {
  MeResponse,
  PendingRatingPrompt,
  ProfileBioUpdate,
  ProfileRatingCreate,
  PublicProfile,
  User
} from "../types";

export function getMe(): Promise<MeResponse> {
  return typedIdentity.getMe();
}

export function refreshTelegramProfile(): Promise<MeResponse> {
  return typedIdentity.refreshTelegramProfile();
}

export function getMyProfile(): Promise<PublicProfile> {
  return typedIdentity.getMyProfile();
}

export function updateMyBio(body: ProfileBioUpdate): Promise<User> {
  return typedIdentity.updateMyBio(body);
}

export function getPublicProfile(publicName: string): Promise<PublicProfile> {
  return typedIdentity.getPublicProfile(publicName);
}

export function getMyPendingRatings(): Promise<PendingRatingPrompt[]> {
  return typedIdentity.getMyPendingRatings();
}

export function rateProfile(publicName: string, body: ProfileRatingCreate): Promise<PublicProfile> {
  return typedIdentity.rateProfile(publicName, body);
}