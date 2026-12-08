import { useEffect, useMemo, useState } from "react";
import { Button as AppButton } from "../ui";
import { EditorialEmptyState, EmptyState } from "../layout";
import { SystemSymbol } from "../SystemSymbol";
import { ActionRequestListSkeleton } from "../skeleton";
import { MyRequestsSection } from "../families";
import {
  AccountTradeRequestCard,
  GigabytesTradeRequestCard,
  FamilyCandidateRequestCard
} from "../TradeRequestCard";
import {
  ActionsFamilyWorkspaceList,
  type ActionsFamilyWorkspaceListProps
} from "./ActionsFamilyWorkspaceList";
import type { ActionsTab } from "./ActionsScopePager";
import type { useFeedSnap } from "../../hooks/useFeedSnap";
import type {
  Family,
  OwnerFamilyRequest,
  MarketplaceListingRequest,
  AccountRequest,
  FamilyRequest,
  MyFamily
} from "../../types";
import { triggerTelegramImpact } from "../../telegram";
import { ActionsScrollToTopButton } from "./ActionsScrollToTopButton";

export interface ActionsFeedPanesProps {
  scope: ActionsTab;
  filterKey?: string;
  tradeBusyId: string | null;
  cancellingIds: Set<string>;
  timerPrototype: 1 | 2 | 3 | 4;
  onOpenArchive: () => void;

  // Inbox props
  inboxFeedSnap: ReturnType<typeof useFeedSnap>;
  inboxTotalCount: number;
  visibleInboxCount: number;
  inboxArchiveCount: number;
  filteredSellerGbRequests: MarketplaceListingRequest[];
  filteredSellerAccountRequests: AccountRequest[];
  filteredOwnerCandidateRequests: Array<{ family: Family; request: OwnerFamilyRequest }>;
  visibleCandidateCount: number;
  onAcceptGbRequest: (id: string) => void;
  onRejectGbRequest: (id: string) => void;
  onCloseGbRequest: (id: string, outcome: "sold" | "not_sold") => void;
  onAcceptAccountRequest: (id: string) => void;
  onRejectAccountRequest: (id: string) => void;
  onCloseAccountRequest: (id: string, outcome: "sold" | "not_sold") => void;
  onApproveCandidateRequest: (familyId: string, req: OwnerFamilyRequest) => void;
  onRejectCandidateRequest: (familyId: string, req: OwnerFamilyRequest) => void;

  // Outbox props
  outboxFeedSnap: ReturnType<typeof useFeedSnap>;
  outboxTotalCount: number;
  visibleOutboxCount: number;
  outboxArchiveCount: number;
  filteredBuyerGbRequests: MarketplaceListingRequest[];
  filteredBuyerAccountRequests: AccountRequest[];
  filteredFamilyRequests: FamilyRequest[];
  busy: string | null;
  requestsLoading?: boolean;
  hasMoreRequests?: boolean;
  isLoadingMoreRequests?: boolean;
  onLoadMoreRequests?: () => void;
  onCancelGbRequest: (id: string) => void;
  onRemindGbRequest: (id: string) => void;
  onCancelAccountRequest: (id: string) => void;
  onRemindAccountRequest: (id: string) => void;
  onCancelFamilyRequest: (id: string) => void;

  // Family action workspaces
  filteredMemberActionFamilies: MyFamily[];
  familyWorkspaceListProps: Omit<ActionsFamilyWorkspaceListProps, "items">;
}

export function ActionsFeedPane({
  scope,
  filterKey,
  tradeBusyId,
  cancellingIds,
  timerPrototype,
  onOpenArchive,
  inboxFeedSnap,
  inboxTotalCount,
  visibleInboxCount,
  inboxArchiveCount,
  filteredSellerGbRequests,
  filteredSellerAccountRequests,
  filteredOwnerCandidateRequests,
  visibleCandidateCount,
  onAcceptGbRequest,
  onRejectGbRequest,
  onCloseGbRequest,
  onAcceptAccountRequest,
  onRejectAccountRequest,
  onCloseAccountRequest,
  onApproveCandidateRequest,
  onRejectCandidateRequest,
  outboxFeedSnap,
  outboxTotalCount,
  visibleOutboxCount,
  outboxArchiveCount,
  filteredBuyerGbRequests,
  filteredBuyerAccountRequests,
  filteredFamilyRequests,
  busy,
  requestsLoading,
  hasMoreRequests,
  isLoadingMoreRequests,
  onLoadMoreRequests,
  onCancelGbRequest,
  onRemindGbRequest,
  onCancelAccountRequest,
  onRemindAccountRequest,
  onCancelFamilyRequest,
  filteredMemberActionFamilies,
  familyWorkspaceListProps
}: ActionsFeedPanesProps) {
  const [expandedRequestId, setExpandedRequestId] = useState<string | null>(null);

  const visibleRequestIds = useMemo(() => {
    const ids = new Set<string>();
    if (scope === "inbox") {
      for (const item of filteredSellerGbRequests) ids.add(`gb:${item.id}`);
      for (const item of filteredSellerAccountRequests) ids.add(`acc:${item.id}`);
      for (const { request } of filteredOwnerCandidateRequests) ids.add(`cand:${request.id}`);
    } else {
      for (const item of filteredBuyerGbRequests) ids.add(`gb:${item.id}`);
      for (const item of filteredBuyerAccountRequests) ids.add(`acc:${item.id}`);
      for (const item of filteredFamilyRequests) ids.add(`fam:${item.id}`);
    }
    return ids;
  }, [
    scope,
    filteredSellerGbRequests,
    filteredSellerAccountRequests,
    filteredOwnerCandidateRequests,
    filteredBuyerGbRequests,
    filteredBuyerAccountRequests,
    filteredFamilyRequests
  ]);

  useEffect(() => {
    setExpandedRequestId(null);
  }, [scope, filterKey]);

  useEffect(() => {
    if (expandedRequestId && !visibleRequestIds.has(expandedRequestId)) {
      setExpandedRequestId(null);
    }
  }, [expandedRequestId, visibleRequestIds]);

  const handleToggleRequest = (key: string) => {
    setExpandedRequestId((prev) => {
      if (prev === key) return null;
      if (prev !== null) return null;
      return key;
    });
  };
  if (scope === "inbox") {
    return (
      <div className="actions-tab-content-wrap">
        <div
          className="actions-tab-content my-feed-scroll"
          ref={inboxFeedSnap.containerRef}
          {...inboxFeedSnap.scrollHandlers}
          data-testid="actions-inbox-pane"
        >
        {requestsLoading && inboxTotalCount === 0 ? (
          <ActionRequestListSkeleton count={3} label="Загружаем входящие заявки" />
        ) : inboxTotalCount === 0 ? (
          <EditorialEmptyState
            lead="Нет входящих заявок."
            body={
              inboxArchiveCount > 0
                ? "Старые сделки лежат в архиве."
                : "Новые запросы появятся здесь."
            }
            action={
              inboxArchiveCount > 0 ? (
                <AppButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    triggerTelegramImpact("light");
                    onOpenArchive();
                  }}
                >
                  <SystemSymbol name="archive" size={15} />
                  <span>Открыть архив ({inboxArchiveCount})</span>
                </AppButton>
              ) : undefined
            }
          />
        ) : visibleInboxCount === 0 ? (
          <EmptyState
            icon={<SystemSymbol name="checklist" size={32} />}
            title="Ничего не найдено"
          >
            <span className="actions-empty-state-text">
              Нет входящих заявок по&nbsp;выбранным фильтрам
            </span>
          </EmptyState>
        ) : (
          <div className="sm-market-family-list">
            {filteredSellerGbRequests.length > 0 && (
              <section className="actions-feed-group" data-testid="marketplace-actions-card">
                {filteredSellerGbRequests.map((item) => {
                  const key = `gb:${item.id}`;
                  return (
                    <GigabytesTradeRequestCard
                      key={item.id}
                      request={item}
                      busy={tradeBusyId === item.id}
                      isArchiving={cancellingIds.has(item.id)}
                      expanded={expandedRequestId === key}
                      isDimmed={expandedRequestId !== null && expandedRequestId !== key}
                      onToggle={() => handleToggleRequest(key)}
                      timerPrototype={timerPrototype}
                      onAccept={(id) => void onAcceptGbRequest(id)}
                      onReject={(id) => void onRejectGbRequest(id)}
                      onClose={(id, outcome) => void onCloseGbRequest(id, outcome)}
                    />
                  );
                })}
              </section>
            )}

            {filteredSellerAccountRequests.length > 0 && (
              <section className="actions-feed-group" data-testid="account-sales-actions-card">
                {filteredSellerAccountRequests.map((item) => {
                  const key = `acc:${item.id}`;
                  return (
                    <AccountTradeRequestCard
                      key={item.id}
                      request={item}
                      busy={tradeBusyId === item.id}
                      isArchiving={cancellingIds.has(item.id)}
                      expanded={expandedRequestId === key}
                      isDimmed={expandedRequestId !== null && expandedRequestId !== key}
                      onToggle={() => handleToggleRequest(key)}
                      timerPrototype={timerPrototype}
                      onAccept={(id) => void onAcceptAccountRequest(id)}
                      onReject={(id) => void onRejectAccountRequest(id)}
                      onClose={(id, outcome) => void onCloseAccountRequest(id, outcome)}
                    />
                  );
                })}
              </section>
            )}

            {(filteredOwnerCandidateRequests.length > 0 || (visibleCandidateCount > 0 && filteredOwnerCandidateRequests.length === 0)) && (
              <section className="actions-feed-group" data-testid="family-sales-actions-card">
                {filteredOwnerCandidateRequests.length > 0 ? (
                  filteredOwnerCandidateRequests.map(({ family, request }) => {
                    const key = `cand:${request.id}`;
                    return (
                      <FamilyCandidateRequestCard
                        key={request.id}
                        family={family}
                        request={request}
                        busy={tradeBusyId === request.id}
                        isArchiving={cancellingIds.has(request.id)}
                        expanded={expandedRequestId === key}
                        isDimmed={expandedRequestId !== null && expandedRequestId !== key}
                        onToggle={() => handleToggleRequest(key)}
                        timerPrototype={timerPrototype}
                        onAccept={onApproveCandidateRequest}
                        onReject={onRejectCandidateRequest}
                      />
                    );
                  })
                ) : (
                  <ActionRequestListSkeleton count={visibleCandidateCount} label="Загружаем заявки" />
                )}
              </section>
            )}

            </div>
          )}
        </div>
        {inboxTotalCount > 0 && (
          <ActionsScrollToTopButton
            containerRef={inboxFeedSnap.containerRef}
            testId="actions-inbox-scroll-to-top-btn"
          />
        )}
      </div>
    );
  }

  return (
    <div className="actions-tab-content-wrap">
      <div
        className="actions-tab-content my-feed-scroll"
        ref={outboxFeedSnap.containerRef}
        {...outboxFeedSnap.scrollHandlers}
        data-testid="actions-outbox-pane"
      >
      {requestsLoading && outboxTotalCount === 0 ? (
        <ActionRequestListSkeleton count={3} label="Загружаем исходящие заявки" />
      ) : outboxTotalCount === 0 ? (
        <EditorialEmptyState
          lead="Нет активных заявок."
          body={
            outboxArchiveCount > 0
              ? "Старые заявки лежат в архиве."
              : "Твои заявки появятся здесь."
          }
          action={
            outboxArchiveCount > 0 ? (
              <AppButton
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  triggerTelegramImpact("light");
                  onOpenArchive();
                }}
              >
                <SystemSymbol name="archive" size={15} />
                <span>Открыть архив ({outboxArchiveCount})</span>
              </AppButton>
            ) : undefined
          }
        />
      ) : visibleOutboxCount === 0 ? (
        <EmptyState
          icon={<SystemSymbol name="paperplane" size={32} />}
          title="Ничего не найдено"
        >
          <span className="actions-empty-state-text">
            Нет заявок по&nbsp;выбранным фильтрам
          </span>
        </EmptyState>
      ) : (
        <div className="sm-market-family-list">
          {filteredBuyerGbRequests.length > 0 && (
            <section className="actions-feed-group" data-testid="marketplace-purchase-actions-card">
              {filteredBuyerGbRequests.map((item) => {
                const key = `gb:${item.id}`;
                return (
                  <GigabytesTradeRequestCard
                    key={item.id}
                    request={item}
                    busy={tradeBusyId === item.id}
                    isArchiving={cancellingIds.has(item.id)}
                    expanded={expandedRequestId === key}
                    isDimmed={expandedRequestId !== null && expandedRequestId !== key}
                    onToggle={() => handleToggleRequest(key)}
                    timerPrototype={timerPrototype}
                    onCancel={(id) => void onCancelGbRequest(id)}
                    onRemind={(id) => void onRemindGbRequest(id)}
                  />
                );
              })}
            </section>
          )}

          {filteredBuyerAccountRequests.length > 0 && (
            <section className="actions-feed-group" data-testid="account-purchase-actions-card">
              {filteredBuyerAccountRequests.map((item) => {
                const key = `acc:${item.id}`;
                return (
                  <AccountTradeRequestCard
                    key={item.id}
                    request={item}
                    busy={tradeBusyId === item.id}
                    isArchiving={cancellingIds.has(item.id)}
                    expanded={expandedRequestId === key}
                    isDimmed={expandedRequestId !== null && expandedRequestId !== key}
                    onToggle={() => handleToggleRequest(key)}
                    timerPrototype={timerPrototype}
                    onCancel={(id) => void onCancelAccountRequest(id)}
                    onRemind={(id) => void onRemindAccountRequest(id)}
                  />
                );
              })}
            </section>
          )}

          {filteredFamilyRequests.length > 0 && (
            <>
              <MyRequestsSection
                requests={filteredFamilyRequests}
                busy={busy}
                isLoading={requestsLoading}
                cancellingIds={cancellingIds}
                expandedRequestId={expandedRequestId}
                onToggleRequest={handleToggleRequest}
                onCancelRequest={onCancelFamilyRequest}
              />
              {hasMoreRequests && onLoadMoreRequests ? (
                <AppButton
                  type="button"
                  variant="secondary"
                  fullWidth
                  disabled={isLoadingMoreRequests}
                  onClick={onLoadMoreRequests}
                >
                  <SystemSymbol name="chevron.down" size={15} />
                  <span>{isLoadingMoreRequests ? "Загружаем заявки..." : "Показать ещё заявки"}</span>
                </AppButton>
              ) : null}
            </>
          )}

          {filteredMemberActionFamilies.length > 0 && (
            <section className="actions-feed-group">
              <ActionsFamilyWorkspaceList
                items={filteredMemberActionFamilies}
                {...familyWorkspaceListProps}
              />
            </section>
          )}

        </div>
      )}
    </div>
    {outboxTotalCount > 0 && (
      <ActionsScrollToTopButton
        containerRef={outboxFeedSnap.containerRef}
        testId="actions-outbox-scroll-to-top-btn"
      />
    )}
  </div>
);
}
