
from datetime import datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.pending_upload import PendingUpload


async def create_pending_upload(
    db: AsyncSession,
    *,
    user_id: UUID,
    folder_id: UUID | None,
    filename: str,
    object_key: str,
    content_type: str,
    size: int,
    expires_at: datetime,
) -> PendingUpload:

    pending_upload = PendingUpload(
        user_id=user_id,
        folder_id=folder_id,
        filename=filename,
        object_key=object_key,
        content_type=content_type,
        size=size,
        expires_at=expires_at,
    )

    db.add(pending_upload)

    await db.commit()
    await db.refresh(pending_upload)

    return pending_upload


async def get_pending_upload(
    db: AsyncSession,
    upload_id: UUID,
    user_id: UUID,
) -> PendingUpload | None:
    result = await db.execute(
        select(PendingUpload)
        .where(
            PendingUpload.id == upload_id,
            PendingUpload.user_id == user_id,
        )
        .with_for_update()
    )
    return result.scalar_one_or_none()


async def delete_pending_upload(
    db: AsyncSession,
    pending_upload: PendingUpload,
) -> None:

    await db.delete(pending_upload)
    await db.commit()


async def get_expired_uploads(
    db: AsyncSession,
    now: datetime,
) -> list[PendingUpload]:

    result = await db.execute(
        select(PendingUpload).where(
            PendingUpload.expires_at <= now,
        )
    )

    return list(result.scalars().all())
