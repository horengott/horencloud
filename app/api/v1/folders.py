
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.database.session import get_db
from app.core.dependencies import get_current_user
from app.models.user import User
from app.repositories import folder as folder_repo
from app.schemas.folder import FolderCreate, FolderUpdate, FolderRead


router = APIRouter(prefix="/folders", tags=["Folders"])


@router.get("", response_model=list[FolderRead])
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


@router.get("/{folder_id}", response_model=FolderRead)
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
            status_code=404,
            detail="Folder not found",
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
                status_code=404,
                detail="Parent folder not found",
            )

    return await folder_repo.create_folder(
        db,
        current_user.id,
        payload.name,
        payload.parent_id,
    )


@router.patch("/{folder_id}", response_model=FolderRead)
async def update_folder(
    folder_id: UUID,
    payload: FolderUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    folder = await folder_repo.get_folder(
        db,
        folder_id,
        current_user.id,
    )

    if folder is None:
        raise HTTPException(status_code=404, detail="Folder not found")

    changes = payload.model_dump(exclude_unset=True)

    if "parent_id" in changes:
        parent_id = changes["parent_id"]

        if parent_id == folder.id:
            raise HTTPException(
                status_code=400,
                detail="A folder cannot be its own parent",
            )

        if parent_id is not None:
            parent = await folder_repo.get_folder(
                db,
                parent_id,
                current_user.id,
            )

            if parent is None:
                raise HTTPException(
                    status_code=404,
                    detail="Parent folder not found",
                )

            # TODO: comprobar que el nuevo padre no sea
            # un descendiente de la carpeta que estamos moviendo.

    return await folder_repo.update_folder(
        db,
        folder,
        **changes,
    )


@router.delete("/{folder_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_folder(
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
        raise HTTPException(status_code=404, detail="Folder not found")

    await folder_repo.delete_folder(db, folder)
