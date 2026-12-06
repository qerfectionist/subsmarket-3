from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

DealKind = Literal["family_member", "marketplace_gb", "marketplace_account"]


class TelegramUserData(BaseModel):
    telegram_user_id: int
    username: str | None = None
    first_name: str
    last_name: str | None = None
    photo_url: str | None = None


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    telegram_user_id: int
    username: str
    first_name: str
    last_name: str | None
    photo_url: str | None
    public_name: str | None = None
    bio: str | None = None
    status: str
    is_trusted_organizer: bool = False
    created_at: datetime | None = None


class MeResponse(BaseModel):
    ok: bool
    user: UserOut | None = None
    error: str | None = None
    message: str | None = None


class ProfileBioUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    bio: str | None = Field(default=None, max_length=140)

    @field_validator("bio")
    @classmethod
    def normalize_bio(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = " ".join(value.strip().split())
        if not cleaned:
            return None
        if len(cleaned) > 140:
            raise ValueError("BIO_TOO_LONG")
        return cleaned


class ProfileRatingCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    deal_kind: DealKind
    deal_id: uuid.UUID
    score: int = Field(ge=1, le=5)


class ProfileFamilyOfferOut(BaseModel):
    id: uuid.UUID
    family_type: Literal["subscription", "tariff"]
    service_slug: str
    service_name: str
    service_variant: str | None = None
    plan_name: str | None = None
    period: Literal["monthly", "yearly"]
    member_share_kzt: int
    max_members: int
    free_slots: int
    payment_verified: bool


class ProfileGigabytesOfferOut(BaseModel):
    id: uuid.UUID
    operator_slug: str
    operator_name: str
    sale_mode: Literal["per_gb", "bundle"]
    price_per_gb_kzt: int
    bundle_price_kzt: int | None = None
    max_gb: int | None = None
    validity_days: int | None = None


class ProfileAccountOfferOut(BaseModel):
    id: uuid.UUID
    service_slug: str
    service_name: str
    title: str
    plan_name: str | None = None
    period_months: int | None = None
    delivery: str | None = None
    price_kzt: int


class PendingRatingDealOut(BaseModel):
    deal_kind: DealKind
    deal_id: uuid.UUID
    title: str
    service_slug: str
    family_type: Literal["subscription", "tariff"] | None = None
    my_score: int | None = None


class PendingRatingPromptOut(BaseModel):
    deal_kind: DealKind
    deal_id: uuid.UUID
    family_id: uuid.UUID | None = None
    ratee_public_name: str
    title: str
    service_slug: str
    family_type: Literal["subscription", "tariff"] | None = None


BadgeKey = Literal[
    "early_adopter",
    "fast_reply",
    "top_rating",
    "deal_pro",
    "steady_family",
    "multi_family",
]


class ProfileMeritBadgeOut(BaseModel):
    key: BadgeKey
    level: int = Field(default=1, ge=1)
    max_level: int = Field(default=5, ge=1)
    title: str
    earned: bool
    metric_label: str
    description: str
    progress_current: int = Field(ge=0)
    progress_target: int = Field(ge=1)
    milestones: list[int] = Field(default_factory=list)
    unit_label: str = ""


class ProfileTrackStatRowOut(BaseModel):
    label: str
    value: str


class ProfileTrackOut(BaseModel):
    key: Literal["seller", "family"]
    title: str
    level: int = Field(ge=1, le=5)
    max_level: int = Field(default=5, ge=1)
    status_label: str
    progress_current: int = Field(ge=0)
    progress_target: int = Field(ge=1)
    next_hint: str
    rows: list[ProfileTrackStatRowOut] = Field(default_factory=list)


class PublicProfileOut(BaseModel):
    public_name: str
    is_trusted_organizer: bool
    member_since: datetime
    bio: str | None = None
    rating_avg: float | None = None
    ratings_count: int = Field(ge=0)
    completed_deals_count: int = Field(ge=0)
    response_median_minutes: int | None = None
    recent_brand_slugs: list[str]
    merit_badges: list[ProfileMeritBadgeOut] = Field(default_factory=list)
    personal_tracks: list[ProfileTrackOut] = Field(default_factory=list)
    family_offers: list[ProfileFamilyOfferOut]
    gigabytes_offers: list[ProfileGigabytesOfferOut]
    account_offers: list[ProfileAccountOfferOut]
    rateable_deals: list[PendingRatingDealOut]
    is_self: bool
