from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import User


async def get_user_by_id(
    db: AsyncSession,
    user_id,
):
    result = await db.execute(
        select(User).where(User.id == user_id)
    )

    return result.scalar_one_or_none()


async def get_user_by_telegram_id(
    db: AsyncSession,
    telegram_id: int,
):
    result = await db.execute(
        select(User).where(
            User.telegram_id == telegram_id
        )
    )

    return result.scalar_one_or_none()


async def get_or_create_telegram_user(
    db: AsyncSession,
    telegram_user: dict,
):
    telegram_id = telegram_user["id"]

    statement = insert(User).values(
        telegram_id=telegram_id,
        username=telegram_user.get("username"),
        first_name=telegram_user["first_name"],
        last_name=telegram_user.get("last_name"),
    )

    statement = statement.on_conflict_do_update(
        index_elements=[User.telegram_id],
        set_={
            "username": statement.excluded.username,
            "first_name": statement.excluded.first_name,
            "last_name": statement.excluded.last_name,
            "updated_at": statement.excluded.updated_at,
        },
    ).returning(User)

    result = await db.execute(statement)
    user = result.scalar_one()

    await db.commit()

    return user