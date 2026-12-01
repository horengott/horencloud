from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.database.session import get_db
from app.core.dependencies import get_current_user

from app.models.user import User

from app.repositories import folder as folder_repo

from app.schemas.folder import (
    FolderCreate,
    FolderUpdate,
    FolderRead,
)

from app.services.folder import (
    update_user_folder,
    delete_user_folder,
)


router = APIRouter(
    prefix="/folders",
    tags=["Folders"],
)


@router.get(
    "",
    response_model=list[FolderRead],
)
async def list_folders(
    parent_id: UUID | None = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await folder_repo.get_folders(
        db,
        current_user.id,
        parent_id,
    )


@router.get(
    "/{folder_id}",
    response_model=FolderRead,
)
async def get_folder(
    folder_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    folder = await folder_repo.get_folder(
        db,
        folder_id,
        current_user.id,
    )

    if folder is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="folder not found",
        )

    return folder


@router.post(
    "",
    response_model=FolderRead,
    status_code=status.HTTP_201_CREATED,
)
async def create_folder(
    payload: FolderCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if payload.parent_id is not None:
        parent = await folder_repo.get_folder(
            db,
            payload.parent_id,
            current_user.id,
        )

        if parent is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="parent folder not found",
            )

    return await folder_repo.create_folder(
        db,
        current_user.id,
        payload.name.strip(),
        payload.parent_id,
    )


@router.patch(
    "/{folder_id}",
    response_model=FolderRead,
)
async def update_folder(
    folder_id: UUID,
    payload: FolderUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    changes = payload.model_dump(exclude_unset=True)

    return await update_user_folder(
        db,
        current_user,
        folder_id,
        changes,
    )


@router.delete(
    "/{folder_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remove_folder(
    folder_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await delete_user_folder(
        db,
        current_user,
        folder_id,
    )