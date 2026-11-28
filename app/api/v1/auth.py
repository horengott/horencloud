from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.core.telegram import validate_telegram_init_data
from app.database.session import get_db
from app.repositories.user import get_or_create_telegram_user
from app.schemas.auth import TelegramAuthRequest, TokenResponse


router = APIRouter(
    prefix="/auth",
    tags=["Authentication"],
)


@router.post(
    "/telegram",
    response_model=TokenResponse,
)
async def authenticate_telegram(
    payload: TelegramAuthRequest,
    db: AsyncSession = Depends(get_db),
):
    telegram_user = validate_telegram_init_data(
        payload.init_data
    )

    user = await get_or_create_telegram_user(
        db,
        telegram_user,
    )

    access_token = create_access_token(user.id)

    return TokenResponse(
        access_token=access_token,
    )