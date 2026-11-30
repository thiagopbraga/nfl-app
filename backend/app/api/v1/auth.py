"""Endpoints de autenticação JWT e preferências de usuário."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.models.entities import User
from app.schemas.nfl import (
    AuthTokenResponse,
    UserLoginRequest,
    UserPreferencesUpdate,
    UserProfileResponse,
    UserRegisterRequest,
)
from app.services.espn_client import normalize_abbr

router = APIRouter(prefix="/auth", tags=["Auth"])


def _to_profile(user: User) -> UserProfileResponse:
    return UserProfileResponse(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        favorite_team=user.favorite_team,
        region=user.region,
        locale=user.locale,
        spoiler_free=user.spoiler_free,
        is_admin=user.is_admin,
    )


@router.post("/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
async def register(
    payload: UserRegisterRequest,
    db: AsyncSession = Depends(get_db),
) -> AuthTokenResponse:
    normalized_email = payload.email.strip().lower()
    if "@" not in normalized_email:
        raise HTTPException(status_code=400, detail="Invalid email format")

    existing = await db.scalar(select(User).where(User.email == normalized_email))
    if existing is not None:
        raise HTTPException(status_code=409, detail="Email already registered")

    fav = normalize_abbr(payload.favorite_team) if payload.favorite_team else None
    is_admin = normalized_email in get_settings().admin_emails_set
    user = User(
        email=normalized_email,
        display_name=payload.display_name.strip(),
        password_hash=hash_password(payload.password),
        favorite_team=fav,
        region=payload.region.upper() if payload.region.upper() in ("BR", "US") else "BR",
        locale=payload.locale,
        spoiler_free=payload.spoiler_free,
        is_admin=is_admin,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)

    token = create_access_token(user.id, user.email)
    return AuthTokenResponse(access_token=token, user=_to_profile(user))


@router.post("/login", response_model=AuthTokenResponse)
async def login(
    payload: UserLoginRequest,
    db: AsyncSession = Depends(get_db),
) -> AuthTokenResponse:
    normalized_email = payload.email.strip().lower()
    user = await db.scalar(select(User).where(User.email == normalized_email))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    if normalized_email in get_settings().admin_emails_set and not user.is_admin:
        user.is_admin = True
        await db.commit()
        await db.refresh(user)

    token = create_access_token(user.id, user.email)
    return AuthTokenResponse(access_token=token, user=_to_profile(user))


@router.get("/me", response_model=UserProfileResponse)
async def get_me(user: User = Depends(get_current_user)) -> UserProfileResponse:
    return _to_profile(user)


@router.patch("/me/preferences", response_model=UserProfileResponse)
async def update_my_preferences(
    payload: UserPreferencesUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserProfileResponse:
    fields = payload.model_fields_set
    if "favorite_team" in fields:
        user.favorite_team = normalize_abbr(payload.favorite_team) if payload.favorite_team else None
    if payload.region is not None and payload.region.upper() in ("BR", "US"):
        user.region = payload.region.upper()
    if payload.locale is not None:
        user.locale = payload.locale
    if payload.spoiler_free is not None:
        user.spoiler_free = payload.spoiler_free

    await db.commit()
    await db.refresh(user)
    return _to_profile(user)
