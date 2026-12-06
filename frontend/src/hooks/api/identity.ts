import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  getMe,
  getMyPendingRatings,
  getMyProfile,
  getPublicProfile,
  rateProfile,
  refreshTelegramProfile,
  updateMyBio
} from "../../api";
import type { ProfileBioUpdate, ProfileRatingCreate } from "../../types";
import { queryKeys } from "./queryKeys";

export function useMe() {
  return useQuery({ queryKey: queryKeys.me, queryFn: getMe });
}

export function useRefreshTelegramProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: refreshTelegramProfile,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.me });
      void qc.invalidateQueries({ queryKey: queryKeys.myProfile });
    }
  });
}

export function useMyProfile(enabled = true) {
  return useQuery({
    queryKey: queryKeys.myProfile,
    queryFn: getMyProfile,
    enabled
  });
}

export function usePublicProfile(publicName: string | null) {
  return useQuery({
    queryKey: queryKeys.publicProfile(publicName ?? ""),
    queryFn: () => getPublicProfile(publicName!),
    enabled: Boolean(publicName)
  });
}

export function useUpdateMyBio() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ProfileBioUpdate) => updateMyBio(body),
    onSuccess: (updatedUser) => {
      void qc.invalidateQueries({ queryKey: queryKeys.me });
      void qc.invalidateQueries({ queryKey: queryKeys.myProfile });
      if (updatedUser.public_name) {
        void qc.invalidateQueries({ queryKey: queryKeys.publicProfile(updatedUser.public_name) });
      }
    }
  });
}

export function useMyPendingRatings(enabled = true) {
  return useQuery({
    queryKey: queryKeys.pendingRatings,
    queryFn: getMyPendingRatings,
    enabled
  });
}

export function useRateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ publicName, body }: { publicName: string; body: ProfileRatingCreate }) =>
      rateProfile(publicName, body),
    onSuccess: (updatedProfile, { publicName }) => {
      qc.setQueryData(queryKeys.publicProfile(publicName), updatedProfile);
      void qc.invalidateQueries({ queryKey: queryKeys.pendingRatings });
      void qc.invalidateQueries({ queryKey: ["families"] });
      void qc.invalidateQueries({ queryKey: ["marketplace"] });
    }
  });
}