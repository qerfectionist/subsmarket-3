import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button as AppButton, Input } from "../ui";
import { SystemSymbol } from "../SystemSymbol";
import { formatError } from "../../format";
import { useConnectWhatsappChat, useSetFamilyChatKind } from "../../hooks/api";
import { queryKeys } from "../../hooks/api/queryKeys";
import {
  openExternalLink,
  openTelegramLink,
  triggerTelegramImpact,
  triggerTelegramNotification
} from "../../telegram";
import type { FamilyChat } from "../../types";

/** How long the panel keeps checking whether the bot joined the new group. */
const TELEGRAM_POLL_MS = 4000;
const TELEGRAM_POLL_LIMIT_MS = 5 * 60 * 1000;
const WHATSAPP_LINK_RE = /^(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?[A-Za-z0-9]{10,40}\/?(?:\?.*)?$/;

export function openFamilyChat(chat: FamilyChat) {
  if (!chat.invite_url) return;
  if (chat.kind === "telegram") openTelegramLink(chat.invite_url);
  else openExternalLink(chat.invite_url);
}

/** «Чат семьи» for the owner and added members once the chat is connected. */
export function FamilyChatButton({ chat }: { chat: FamilyChat | null | undefined }) {
  if (!chat?.invite_url) return null;
  const isTelegram = chat.kind === "telegram";
  const messenger = isTelegram ? "Telegram" : "WhatsApp";
  return (
    <button
      type="button"
      className={`family-fact-btn-tg${isTelegram ? "" : " is-whatsapp"}`}
      data-testid="family-chat-button"
      data-chat-url={chat.invite_url}
      aria-label={`Открыть чат семьи в ${messenger}`}
      onClick={() => {
        triggerTelegramImpact("light");
        openFamilyChat(chat);
      }}
    >
      <SystemSymbol name={isTelegram ? "paperplane" : "message"} size={14} />
      <span>{messenger}</span>
    </button>
  );
}

/** Owner's steps to connect the family chat in Telegram or WhatsApp. */
export function FamilyChatConnect({
  familyId,
  chat,
  groupName
}: {
  familyId: string;
  chat: FamilyChat;
  groupName: string;
}) {
  const queryClient = useQueryClient();
  const setKind = useSetFamilyChatKind();
  const connectWhatsapp = useConnectWhatsappChat();
  const [link, setLink] = useState("");
  const [linkTouched, setLinkTouched] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const waiting = chat.kind === "telegram" && chat.status === "pending";

  // The bot reports the new group to the server; keep asking for a while.
  useEffect(() => {
    if (!waiting) return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      if (Date.now() - started > TELEGRAM_POLL_LIMIT_MS) {
        window.clearInterval(timer);
        return;
      }
      if (document.visibilityState === "visible") {
        void queryClient.invalidateQueries({ queryKey: queryKeys.myFamilies });
      }
    }, TELEGRAM_POLL_MS);
    return () => window.clearInterval(timer);
  }, [waiting, queryClient]);

  async function switchTo(kind: FamilyChat["kind"]) {
    setError(null);
    try {
      await setKind.mutateAsync({ familyId, kind });
    } catch (caught) {
      setError(formatError(caught));
    }
  }

  async function copyName() {
    try {
      await navigator.clipboard?.writeText(groupName);
      setCopied(true);
      triggerTelegramNotification("success");
    } catch {
      setCopied(false);
    }
  }

  async function saveLink() {
    setLinkTouched(true);
    if (!WHATSAPP_LINK_RE.test(link.trim())) return;
    setError(null);
    try {
      await connectWhatsapp.mutateAsync({ familyId, url: link.trim() });
      triggerTelegramNotification("success");
    } catch (caught) {
      setError(formatError(caught));
    }
  }

  if (chat.status === "connected") {
    return (
      <section className="family-chat-panel" data-testid="family-chat-panel" data-chat-status="connected">
        <div className="family-chat-head">
          <div className="family-chat-title-group">
            <span className="family-chat-badge is-connected" aria-hidden="true">
              <SystemSymbol name="checkmark" size={16} />
            </span>
            <div className="family-chat-heading">
              <h3>Чат подключён</h3>
              <p className="family-chat-sub">
                {chat.kind === "telegram"
                  ? "Ссылка из Telegram откроется участникам"
                  : "Ссылка из WhatsApp откроется участникам"}
              </p>
            </div>
          </div>
        </div>
        <FamilyChatButton chat={chat} />
      </section>
    );
  }

  const isTelegram = chat.kind === "telegram";
  const targetKind: FamilyChat["kind"] = isTelegram ? "whatsapp" : "telegram";
  const linkInvalid = linkTouched && !WHATSAPP_LINK_RE.test(link.trim());

  return (
    <section
      className="family-chat-panel"
      data-testid="family-chat-panel"
      data-chat-status="pending"
      data-chat-kind={chat.kind}
    >
      <div className="family-chat-head">
        <div className="family-chat-title-group">
          <span
            className={`family-chat-badge ${isTelegram ? "is-telegram" : "is-whatsapp"}`}
            aria-hidden="true"
          >
            <SystemSymbol name={isTelegram ? "paperplane" : "message"} size={15} />
          </span>
          <div className="family-chat-heading">
            <h3>Чат семьи</h3>
            <p className="family-chat-sub">
              {isTelegram ? "Бот подключит Telegram сам" : "WhatsApp по ссылке-приглашению"}
            </p>
          </div>
        </div>

        <button
          type="button"
          className="family-chat-switch"
          data-testid="family-chat-switch"
          disabled={setKind.isPending}
          aria-label={isTelegram ? "Переключить на WhatsApp" : "Переключить на Telegram"}
          onClick={() => void switchTo(targetKind)}
        >
          <span
            className={`family-chat-switch-dot is-${targetKind}`}
            aria-hidden="true"
          />
          <span>{isTelegram ? "WhatsApp" : "Telegram"}</span>
        </button>
      </div>

      {isTelegram ? (
        <>
          <p className="family-chat-lead">
            Откроется Telegram — нажмите «Создать группу», бот сам выдаст ссылку{"\u00A0"}участникам.
          </p>
          <AppButton
            type="button"
            fullWidth
            className="family-chat-cta"
            data-testid="family-chat-create-telegram"
            onClick={() => chat.connect_url && openTelegramLink(chat.connect_url)}
          >
            <span className="family-chat-cta-inner">
              <SystemSymbol name="paperplane" size={15} />
              <span>Создать чат</span>
            </span>
          </AppButton>
          <p className="family-chat-wait" aria-live="polite">
            <span className="family-chat-pulse-dot" aria-hidden="true" />
            <span>Ожидаем бота в{"\u00A0"}группе…</span>
          </p>
        </>
      ) : (
        <>
          <ol className="family-chat-steps">
            <li>
              <span className="family-chat-step-num" aria-hidden="true">1</span>
              <div className="family-chat-step-content">
                <span>Скопируйте название</span>
                <button
                  type="button"
                  className={`family-chat-step-btn${copied ? " is-done" : ""}`}
                  data-testid="family-chat-copy-name"
                  onClick={() => void copyName()}
                >
                  <SystemSymbol name={copied ? "checkmark" : "doc.on.doc"} size={13} />
                  <span>{copied ? "Скопировано" : groupName}</span>
                </button>
              </div>
            </li>
            <li>
              <span className="family-chat-step-num" aria-hidden="true">2</span>
              <div className="family-chat-step-content">
                <span>Создайте группу с{"\u00A0"}этим названием</span>
                <button
                  type="button"
                  className="family-chat-step-btn"
                  data-testid="family-chat-open-whatsapp"
                  onClick={() => openExternalLink("https://wa.me/")}
                >
                  <SystemSymbol name="message" size={14} />
                  <span>Открыть WhatsApp</span>
                </button>
              </div>
            </li>
            <li>
              <span className="family-chat-step-num" aria-hidden="true">3</span>
              <div className="family-chat-step-content">
                <span>Вставьте ссылку из{"\u00A0"}«Пригласить по{"\u00A0"}ссылке»</span>
              </div>
            </li>
          </ol>

          <div className="family-chat-input-wrap">
            <Input
              aria-label="Ссылка на группу WhatsApp"
              placeholder="https://chat.whatsapp.com/…"
              data-testid="family-chat-whatsapp-input"
              inputMode="url"
              autoComplete="off"
              error={linkInvalid}
              value={link}
              onBlur={() => setLinkTouched(true)}
              onChange={(event) => setLink(event.target.value)}
            />
            {linkInvalid ? (
              <small className="field-error" role="alert">
                Нужна ссылка вида chat.whatsapp.com/… из{"\u00A0"}«Пригласить по{"\u00A0"}ссылке»
              </small>
            ) : null}
          </div>

          <AppButton
            type="button"
            fullWidth
            className="family-chat-cta"
            data-testid="family-chat-save-whatsapp"
            disabled={connectWhatsapp.isPending || !link.trim()}
            onClick={() => void saveLink()}
          >
            <SystemSymbol name="checkmark.circle" size={16} />
            <span>Сохранить ссылку</span>
          </AppButton>
        </>
      )}

      {error ? (
        <small className="field-error" role="alert">
          {error}
        </small>
      ) : null}
    </section>
  );
}
