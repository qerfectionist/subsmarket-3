from __future__ import annotations

import logging
from typing import Any
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from subsmarket.bot.telegram_api import HttpTelegramApi, TelegramApi, TelegramApiError
from subsmarket.families.chat import (
    TELEGRAM_START_RE,
    connect_telegram_chat,
    migrate_telegram_chat,
)
from subsmarket.families.moderation import (
    moderate_yearly_family,
    parse_admin_telegram_ids,
)
from subsmarket.identity.models import User
from subsmarket.notifications.dispatcher import TelegramBotSender

logger = logging.getLogger(__name__)

START_MESSAGE = (
    "SubsMarket помогает находить людей для семейной подписки или тарифа.\n\n"
    "Откройте Mini App, чтобы найти семью, создать свою семью и контролировать "
    "доступы и оплаты."
)
GROUP_CONNECTED_MESSAGE = (
    "Чат подключён к семье в SubsMarket. Участники получат ссылку на него, "
    "когда вы добавите их в семью."
)
GROUP_PENDING_CONNECTED_MESSAGE = (
    "Группа подключена. Вернитесь в SubsMarket и нажмите «Создать семью»."
)
GROUP_NEEDS_ADMIN_MESSAGE = (
    "Почти готово. Сделайте бота администратором с правом приглашать "
    "участников, затем снова нажмите «Создать чат» в SubsMarket."
)
GROUP_TAKEN_MESSAGE = (
    "Эта группа уже подключена к другой семье. Создайте для семьи отдельную группу."
)
GROUP_UNKNOWN_MESSAGE = (
    "Ссылка устарела. Откройте семью в SubsMarket и нажмите «Создать чат» ещё раз."
)
GROUP_CHAT_TYPES = {"group", "supergroup"}


class BotUpdateResult(dict[str, Any]):
    pass


def _reply(api: TelegramApi, chat_id: int, text: str) -> None:
    try:
        api.call("sendMessage", {"chat_id": chat_id, "text": text})
    except TelegramApiError as exc:
        logger.warning("Bot group reply failed: %s", exc)


def handle_group_message(
    message: dict[str, Any], chat_id: int, *, db: Session | None, api: TelegramApi
) -> BotUpdateResult:
    if db is None:
        return BotUpdateResult(ok=True, handled=False, reason="DB_UNAVAILABLE")

    new_chat_id = message.get("migrate_to_chat_id")
    if isinstance(new_chat_id, int):
        moved = migrate_telegram_chat(
            db, old_chat_id=chat_id, new_chat_id=new_chat_id, api=api
        )
        return BotUpdateResult(
            ok=True, handled=moved, action="FAMILY_CHAT_MIGRATED" if moved else None
        )

    text = message.get("text")
    match = TELEGRAM_START_RE.match(text.strip()) if isinstance(text, str) else None
    if match is None:
        return BotUpdateResult(ok=True, handled=False, reason="GROUP_MESSAGE_IGNORED")

    outcome, _chat = connect_telegram_chat(
        db, token=match.group(1), telegram_chat_id=chat_id, api=api
    )
    replies = {
        "connected": GROUP_CONNECTED_MESSAGE,
        "pending_connected": GROUP_PENDING_CONNECTED_MESSAGE,
        "already_connected": GROUP_CONNECTED_MESSAGE,
        "needs_admin": GROUP_NEEDS_ADMIN_MESSAGE,
        "chat_taken": GROUP_TAKEN_MESSAGE,
        "unknown_token": GROUP_UNKNOWN_MESSAGE,
    }
    _reply(api, chat_id, replies[outcome])
    return BotUpdateResult(
        ok=True, handled=True, action=f"FAMILY_CHAT_{outcome.upper()}"
    )


def _answer_callback(
    api: TelegramApi,
    callback_id: str | None,
    *,
    text: str,
    show_alert: bool = False,
) -> None:
    if not callback_id:
        return
    try:
        api.call(
            "answerCallbackQuery",
            {
                "callback_query_id": callback_id,
                "text": text,
                "show_alert": show_alert,
            },
        )
    except TelegramApiError as exc:
        logger.warning("Bot answerCallbackQuery failed: %s", exc)


def handle_moderation_callback(
    callback_query: dict[str, Any],
    *,
    db: Session | None,
    api: TelegramApi,
) -> BotUpdateResult:
    data = callback_query.get("data")
    if not isinstance(data, str) or not (
        data.startswith("mod_approve:") or data.startswith("mod_reject:")
    ):
        return BotUpdateResult(ok=True, handled=False, reason="UNKNOWN_CALLBACK")

    callback_id = callback_query.get("id")
    callback_id_str = callback_id if isinstance(callback_id, str) else None
    from_user = callback_query.get("from")
    from_id = from_user.get("id") if isinstance(from_user, dict) else None
    if (
        not isinstance(from_id, int)
        or isinstance(from_id, bool)
        or from_id not in parse_admin_telegram_ids()
    ):
        _answer_callback(
            api, callback_id_str, text="Нет прав для модерации.", show_alert=True
        )
        return BotUpdateResult(ok=True, handled=False, reason="MODERATION_FORBIDDEN")

    if db is None:
        return BotUpdateResult(ok=True, handled=False, reason="DB_UNAVAILABLE")

    action, _, raw_family_id = data.partition(":")
    try:
        family_id = UUID(raw_family_id)
    except ValueError:
        _answer_callback(
            api, callback_id_str, text="Некорректный ID семьи.", show_alert=True
        )
        return BotUpdateResult(ok=True, handled=False, reason="INVALID_FAMILY_ID")

    decision = "approve" if action == "mod_approve" else "reject"
    try:
        family = moderate_yearly_family(
            db,
            family_id,
            decision=decision,
            moderator_telegram_id=from_id,
        )
    except HTTPException as exc:
        _answer_callback(
            api,
            callback_id_str,
            text=f"Уже обработано ({exc.detail}).",
            show_alert=True,
        )
        return BotUpdateResult(ok=True, handled=False, reason=str(exc.detail))

    status_label = "Одобрено" if decision == "approve" else "Отклонено"
    _answer_callback(api, callback_id_str, text=status_label)

    message = callback_query.get("message")
    chat = message.get("chat") if isinstance(message, dict) else None
    chat_id = chat.get("id") if isinstance(chat, dict) else None
    message_id = message.get("message_id") if isinstance(message, dict) else None
    old_caption = message.get("caption") if isinstance(message, dict) else None
    if isinstance(chat_id, int) and isinstance(message_id, int):
        new_caption = (
            f"{old_caption}\n\nРешение: {status_label}"
            if isinstance(old_caption, str) and old_caption
            else f"Решение: {status_label}"
        )
        try:
            api.call(
                "editMessageCaption",
                {
                    "chat_id": chat_id,
                    "message_id": message_id,
                    "caption": new_caption,
                    "reply_markup": {"inline_keyboard": []},
                },
            )
        except TelegramApiError as exc:
            logger.warning("Bot editMessageCaption failed: %s", exc)

    action_name = (
        "FAMILY_MODERATION_APPROVED"
        if decision == "approve"
        else "FAMILY_MODERATION_REJECTED"
    )
    return BotUpdateResult(
        ok=True,
        handled=True,
        action=action_name,
        family_id=str(family.id),
    )


def handle_admin_verify_command(
    text: str,
    chat_id: int,
    *,
    db: Session | None,
    sender: TelegramBotSender,
) -> BotUpdateResult:
    if db is None:
        sender.send_message(chat_id, "Ошибка: база данных недоступна.")
        return BotUpdateResult(ok=True, handled=False, reason="DB_UNAVAILABLE")

    parts = text.split()
    cmd = parts[0].lower()
    is_verify = cmd.startswith("/verify")
    if len(parts) < 2:
        action_word = "/verify" if is_verify else "/unverify"
        sender.send_message(
            chat_id,
            f"Использование: {action_word} @username или "
            f"{action_word} <telegram_user_id>",
        )
        return BotUpdateResult(ok=True, handled=True, action="ADMIN_VERIFY_USAGE")

    target = parts[1].strip()
    target_clean = target.lstrip("@").strip()
    user: User | None = None
    if target_clean.isdigit():
        user = db.scalar(
            select(User).where(User.telegram_user_id == int(target_clean))
        )
    if user is None:
        user = db.scalar(
            select(User).where(func.lower(User.username) == target_clean.lower())
        )

    if user is None:
        sender.send_message(
            chat_id, f"Пользователь {target} не найден в SubsMarket."
        )
        return BotUpdateResult(
            ok=True, handled=True, action="ADMIN_VERIFY_USER_NOT_FOUND"
        )

    user.is_trusted_organizer = is_verify
    db.flush()
    status_text = (
        "теперь проверенный организатор (может создавать годовые семьи)."
        if is_verify
        else "больше не проверенный организатор."
    )
    user_display = (
        f"@{user.username}" if user.username else f"ID {user.telegram_user_id}"
    )
    sender.send_message(chat_id, f"Пользователь {user_display} {status_text}")
    return BotUpdateResult(
        ok=True,
        handled=True,
        action="USER_VERIFIED" if is_verify else "USER_UNVERIFIED",
        user_id=str(user.id),
    )


def handle_telegram_update(
    update: dict[str, Any],
    *,
    db: Session | None = None,
    sender: TelegramBotSender | None = None,
    api: TelegramApi | None = None,
) -> BotUpdateResult:
    callback_query = update.get("callback_query")
    if isinstance(callback_query, dict):
        return handle_moderation_callback(
            callback_query, db=db, api=api or HttpTelegramApi()
        )

    message = update.get("message")
    if not isinstance(message, dict):
        return BotUpdateResult(ok=True, handled=False, reason="UNSUPPORTED_UPDATE")

    chat = message.get("chat")
    if not isinstance(chat, dict):
        return BotUpdateResult(ok=True, handled=False, reason="CHAT_MISSING")

    chat_id = chat.get("id")
    if not isinstance(chat_id, int):
        return BotUpdateResult(ok=True, handled=False, reason="CHAT_ID_INVALID")

    if chat.get("type") in GROUP_CHAT_TYPES:
        return handle_group_message(
            message, chat_id, db=db, api=api or HttpTelegramApi()
        )
    if chat.get("type") != "private":
        return BotUpdateResult(ok=True, handled=False, reason="NON_PRIVATE_CHAT")

    from_user = message.get("from")
    from_id = from_user.get("id") if isinstance(from_user, dict) else None
    text = message.get("text")
    if isinstance(text, str):
        cleaned_text = text.strip()
        if (
            cleaned_text.startswith("/verify")
            or cleaned_text.startswith("/unverify")
        ) and isinstance(from_id, int) and from_id in parse_admin_telegram_ids():
            return handle_admin_verify_command(
                cleaned_text,
                chat_id,
                db=db,
                sender=sender or TelegramBotSender(),
            )
        if cleaned_text.startswith("/start"):
            active_sender = sender or TelegramBotSender()
            active_sender.send_message(chat_id, START_MESSAGE)
            return BotUpdateResult(ok=True, handled=True, action="START_SENT")

    active_sender = sender or TelegramBotSender()
    active_sender.send_message(chat_id, START_MESSAGE)
    return BotUpdateResult(ok=True, handled=True, action="HELP_SENT")
