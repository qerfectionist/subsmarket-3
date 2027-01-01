from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from subsmarket.core.database import Base, as_utc, utcnow


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "bio is null or length(bio) <= 140",
            name="users_bio_length_ck",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    telegram_user_id: Mapped[int] = mapped_column(BigInteger, unique=True, index=True)
    username: Mapped[str] = mapped_column(Text)
    first_name: Mapped[str] = mapped_column(Text)
    last_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    photo_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    public_name: Mapped[str | None] = mapped_column(
        Text,
        unique=True,
        nullable=True,
    )
    bio: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_trusted_organizer: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )
    pro_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    status: Mapped[str] = mapped_column(Text, default="active")

    @property
    def has_active_pro(self) -> bool:
        if self.pro_expires_at is None:
            return False
        return as_utc(self.pro_expires_at) > utcnow()
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )


class UserRating(Base):
    __tablename__ = "user_ratings"
    __table_args__ = (
        CheckConstraint("score between 1 and 5", name="user_rating_score_ck"),
        CheckConstraint(
            "deal_kind in ('family_member', 'marketplace_gb', 'marketplace_account')",
            name="user_rating_deal_kind_ck",
        ),
        CheckConstraint(
            "rater_user_id <> ratee_user_id",
            name="user_rating_not_self_ck",
        ),
        UniqueConstraint(
            "rater_user_id",
            "deal_kind",
            "deal_id",
            name="user_rating_unique_deal_uq",
        ),
        Index("user_ratings_ratee_idx", "ratee_user_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    rater_user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE")
    )
    ratee_user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE")
    )
    deal_kind: Mapped[str] = mapped_column(Text)
    deal_id: Mapped[uuid.UUID] = mapped_column()
    score: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )


class PublicNamePool(Base):
    __tablename__ = "public_name_pool"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    modifier: Mapped[str] = mapped_column(Text, nullable=False)
    mascot: Mapped[str] = mapped_column(Text, nullable=False)
    assigned_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        unique=True,
        nullable=True,
    )
    assigned_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    __table_args__ = (
        Index(
            "public_name_pool_assignment_idx",
            "assigned_user_id",
            "id",
        ),
    )
