from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.folder import Folder


async def get_folder(
    db: AsyncSession,
    folder_id: UUID,
    user_id: UUID,
) -> Folder | None:
    result = await db.execute(
        select(Folder).where(
            Folder.id == folder_id,
            Folder.user_id == user_id,
        )
    )

    return result.scalar_one_or_none()


async def get_folders(
    db: AsyncSession,
    user_id: UUID,
    parent_id: UUID | None = None,
) -> list[Folder]:
    result = await db.execute(
        select(Folder)
        .where(
            Folder.user_id == user_id,
            Folder.parent_id == parent_id,
        )
        .order_by(Folder.name)
    )

    return list(result.scalars().all())


async def get_descendant_folder_ids(
    db: AsyncSession,
    folder_id: UUID,
    user_id: UUID,
) -> list[UUID]:
    folder_tree = (
        select(Folder.id.label("id"))
        .where(
            Folder.id == folder_id,
            Folder.user_id == user_id,
        )
        .cte("folder_tree", recursive=True)
    )

    folder_tree = folder_tree.union(
        select(Folder.id)
        .join(
            folder_tree,
            Folder.parent_id == folder_tree.c.id,
        )
        .where(
            Folder.user_id == user_id,
        )
    )

    result = await db.execute(
        select(folder_tree.c.id)
    )

    return list(result.scalars().all())


async def create_folder(
    db: AsyncSession,
    user_id: UUID,
    name: str,
    parent_id: UUID | None = None,
) -> Folder:
    folder = Folder(
        user_id=user_id,
        name=name,
        parent_id=parent_id,
    )

    db.add(folder)

    await db.commit()
    await db.refresh(folder)

    return folder


async def update_folder(
    db: AsyncSession,
    folder: Folder,
    **values,
) -> Folder:
    for key, value in values.items():
        setattr(folder, key, value)

    await db.commit()
    await db.refresh(folder)

    return folder


async def delete_folder(
    db: AsyncSession,
    folder: Folder,
) -> None:
    await db.delete(folder)
    await db.commit()