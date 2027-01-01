from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from subsmarket.core.database import get_auth_db, get_db
from subsmarket.identity.dependencies import get_current_user
from subsmarket.identity.models import User
from subsmarket.identity.profile import (
    get_my_profile,
    get_public_profile,
    submit_user_rating,
    update_my_profile_bio,
)
from subsmarket.identity.ratings import list_my_pending_ratings
from subsmarket.identity.schemas import (
    MeResponse,
    PendingRatingPromptOut,
    ProfileBioUpdate,
    ProfileRatingCreate,
    PublicProfileOut,
    UserOut,
)
from subsmarket.identity.service import PublicNamePoolExhausted, upsert_user
from subsmarket.identity.telegram import parse_telegram_user

router = APIRouter(prefix="/api", tags=["identity"])


def _me_response(db: Session, auth_db: Session, telegram_user) -> MeResponse:
    if not telegram_user.username:
        return MeResponse(
            ok=False,
            error="USERNAME_REQUIRED",
            message="Создайте username в Telegram и снова откройте SubsMarket.",
        )

    try:
        user = upsert_user(auth_db, telegram_user)
    except PublicNamePoolExhausted as exc:
        raise HTTPException(
            status_code=503,
            detail="PUBLIC_NAME_POOL_EXHAUSTED",
        ) from exc
    user_id = user.id
    # Avoid holding the auth session's connection while the response session
    # needs a connection from the same pool.
    if auth_db is not db:
        auth_db.close()
    fresh = db.get(User, user_id)
    if fresh is None:
        db.expire_all()
        fresh = db.get(User, user_id)
    return MeResponse(ok=True, user=fresh)


@router.get("/me", response_model=MeResponse)
def get_me(
    db: Session = Depends(get_db, scope="function"),
    auth_db: Session = Depends(get_auth_db),
    telegram_user=Depends(parse_telegram_user),
) -> MeResponse:
    return _me_response(db, auth_db, telegram_user)


@router.patch("/me/refresh-telegram-profile", response_model=MeResponse)
def refresh_telegram_profile(
    db: Session = Depends(get_db, scope="function"),
    auth_db: Session = Depends(get_auth_db),
    telegram_user=Depends(parse_telegram_user),
) -> MeResponse:
    return _me_response(db, auth_db, telegram_user)


@router.get("/me/profile", response_model=PublicProfileOut)
def get_my_profile_endpoint(
    db: Session = Depends(get_db, scope="function"),
    user: User = Depends(get_current_user),
) -> PublicProfileOut:
    return get_my_profile(db, user)


@router.patch("/me/profile", response_model=UserOut)
def patch_my_profile_endpoint(
    data: ProfileBioUpdate,
    db: Session = Depends(get_db, scope="function"),
    user: User = Depends(get_current_user),
) -> User:
    return update_my_profile_bio(db, user, data)


@router.get("/me/pending-ratings", response_model=list[PendingRatingPromptOut])
def get_my_pending_ratings_endpoint(
    db: Session = Depends(get_db, scope="function"),
    user: User = Depends(get_current_user),
) -> list[PendingRatingPromptOut]:
    return list_my_pending_ratings(db, user)


@router.get("/profiles/{public_name}", response_model=PublicProfileOut)
def get_public_profile_endpoint(
    public_name: str,
    db: Session = Depends(get_db, scope="function"),
    user: User = Depends(get_current_user),
) -> PublicProfileOut:
    return get_public_profile(db, user, public_name)


@router.post("/profiles/{public_name}/ratings", response_model=PublicProfileOut)
def post_profile_rating_endpoint(
    public_name: str,
    data: ProfileRatingCreate,
    db: Session = Depends(get_db, scope="function"),
    user: User = Depends(get_current_user),
) -> PublicProfileOut:
    return submit_user_rating(db, user, public_name, data)
