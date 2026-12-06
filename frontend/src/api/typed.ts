import type { paths } from "./openapi";
import { patch, post, request } from "./client";
import type {
  MeResponse,
  PendingRatingPrompt,
  ProfileBioUpdate,
  ProfileRatingCreate,
  PublicProfile,
  User
} from "../types";

type JsonResponse<Operation> = Operation extends {
  responses: { 200: { content: { "application/json": infer R } } };
}
  ? R
  : never;

type GetOperation<Path extends keyof paths> = paths[Path] extends { get: infer Op } ? Op : never;

type PatchOperation<Path extends keyof paths> = paths[Path] extends { patch: infer Op }
  ? Op
  : never;

/** Typed GET wrapper — expand pilot endpoints here before migrating hand-written api/*.ts */
export function typedGet<Path extends keyof paths>(
  path: Path
): Promise<JsonResponse<GetOperation<Path>>> {
  return request(path as string);
}

/** Typed PATCH wrapper */
export function typedPatch<Path extends keyof paths>(
  path: Path,
  body?: unknown
): Promise<JsonResponse<PatchOperation<Path>>> {
  return patch(path as string, body);
}

export type TypedGetResponse<Path extends keyof paths> = JsonResponse<GetOperation<Path>>;

export type TypedPatchResponse<Path extends keyof paths> = JsonResponse<PatchOperation<Path>>;

/** Pilot: identity endpoints backed by OpenAPI path types */
export const typedIdentity = {
  getMe: (): Promise<MeResponse> =>
    typedGet("/api/me") as Promise<MeResponse>,
  refreshTelegramProfile: (): Promise<MeResponse> =>
    typedPatch("/api/me/refresh-telegram-profile") as Promise<MeResponse>,
  getMyProfile: (): Promise<PublicProfile> =>
    typedGet("/api/me/profile") as Promise<PublicProfile>,
  updateMyBio: (body: ProfileBioUpdate): Promise<User> =>
    typedPatch("/api/me/profile", body) as Promise<User>,
  getPublicProfile: (publicName: string): Promise<PublicProfile> =>
    request<PublicProfile>(`/api/profiles/${encodeURIComponent(publicName)}`),
  getMyPendingRatings: (): Promise<PendingRatingPrompt[]> =>
    request<PendingRatingPrompt[]>("/api/me/pending-ratings"),
  rateProfile: (publicName: string, body: ProfileRatingCreate): Promise<PublicProfile> =>
    post<PublicProfile>(`/api/profiles/${encodeURIComponent(publicName)}/ratings`, body)
};