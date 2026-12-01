from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.file import File


async def get_file(
    db: AsyncSession,
    file_id: UUID,
    user_id: UUID,
) -> File | None:
    result = await db.execute(
        select(File).where(
            File.id == file_id,
            File.user_id == user_id,
        )
    )

    return result.scalar_one_or_none()


async def get_files(
    db: AsyncSession,
    user_id: UUID,
    folder_id: UUID | None = None,
) -> list[File]:
    result = await db.execute(
        select(File)
        .where(
            File.user_id == user_id,
            File.folder_id == folder_id,
        )
        .order_by(File.created_at.desc())
    )

    return list(result.scalars().all())


async def get_files_in_folders(
    db: AsyncSession,
    user_id: UUID,
    folder_ids: list[UUID],
) -> list[File]:
    if not folder_ids:
        return []

    result = await db.execute(
        select(File).where(
            File.user_id == user_id,
            File.folder_id.in_(folder_ids),
        )
    )

    return list(result.scalars().all())


async def update_file(
    db: AsyncSession,
    file: File,
    **values,
) -> File:
    for key, value in values.items():
        setattr(file, key, value)

    await db.commit()
    await db.refresh(file)

    return file


async def delete_file(
    db: AsyncSession,
    file: File,
) -> None:
    await db.delete(file)
    await db.commit()