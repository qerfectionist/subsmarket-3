# Owner workspace invalidation checklist

Owner panel reads three query keys per `familyId`:

- `ownerRequests`
- `familyMembers`
- `familyMemberPayments`

Plus `familyView` / `myFamilies` / `families()` / `familyInvite(familyId)` when membership, settings, visibility, or invites change.

| Mutation | ownerRequests | familyMembers | familyMemberPayments | familyView | myFamilies | other |
|----------|:---:|:---:|:---:|:---:|:---:|:---:|
| useApproveFamilyRequest | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| useRejectFamilyRequest | ✓ | ✓ | — | ✓ | ✓ | — |
| useMarkAccessProvided | ✓ | ✓ | — | ✓ | ✓ | — |
| useRemindAccessConfirmation | — | ✓ | — | — | — | — |
| useCancelMemberBeforeAccess | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| useRemoveMember | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| useConfirmPaymentReceived | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| useMarkPaymentNotReceived | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| useRecordOwnerPrepaidPeriods | ✓ | ✓ | ✓ | — | — | — |
| useSetFamilyChatKind | — | — | — | — | ✓ | — |
| useConnectWhatsappChat | — | — | — | — | ✓ | — |
| useUpdateFamilyDescription | — | — | — | — | ✓ | — |
| useUpdateFamilyPrice | — | — | — | — | ✓ | — |
| useUpdateFamilyPaymentDay | — | — | — | — | ✓ | — |
| useUpdateFamilyVisibility | — | — | — | ✓ | ✓ | `families()` |
| useCloseFamily | ✓ | ✓ | ✓ | ✓ | ✓ | `families()`, `familyAuditLog(familyId)` |
| useConfirmFamilyAvailability | — | — | — | ✓ | ✓ | `families()` |
| useCreate/Rotate/DisableFamilyInvite | — | — | — | — | — | `familyInvite(familyId)` |

Notes:
- Member-side `useReportPaymentPaid`, `useCancelPaymentReport`, and `useReportAccessIssue` invalidate `["familyView"]` broadly (plus `myFamilies`/`myRequests` where applicable).
- `updateFamilyPaymentRequisite` and `uploadPaymentProof` in `frontend/src/api/families.ts` are called directly without React Query mutation hooks.

Source of truth: `frontend/src/hooks/api/families-mutations.ts` `onSuccess` handlers.