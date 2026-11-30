from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.database.session import get_db
from app.core.dependencies import get_current_user
from app.models.user import User
from app.repositories import file as file_repo
from app.repositories import folder as folder_repo
from app.schemas.file import FileRead, FileUpdate, UploadRequest, UploadResponse, ConfirmUploadRequest

from app.services.file import request_file_upload, confirm_file_upload, create_file_download_url, create_file_preview_url


router = APIRouter(prefix="/files", tags=["Files"])


@router.get("", response_model=list[FileRead])
async def list_files(
    folder_id: UUID | None = None,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await file_repo.get_files(
        db,
        current_user.id,
        folder_id,
    )


@router.get("/{file_id}", response_model=FileRead)
async def get_file(
    file_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    file = await file_repo.get_file(
        db,
        file_id,
        current_user.id,
    )

    if file is None:
        raise HTTPException(status_code=404, detail="File not found")

    return file


@router.patch("/{file_id}", response_model=FileRead)
async def update_file(
    file_id: UUID,
    payload: FileUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    file = await file_repo.get_file(
        db,
        file_id,
        current_user.id,
    )

    if file is None:
        raise HTTPException(status_code=404, detail="File not found")

    changes = payload.model_dump(exclude_unset=True)

    if "folder_id" in changes:
        folder_id = changes["folder_id"]

        if folder_id is not None:
            folder = await folder_repo.get_folder(
                db,
                folder_id,
                current_user.id,
            )

            if folder is None:
                raise HTTPException(
                    status_code=404,
                    detail="Destination folder not found",
                )

    return await file_repo.update_file(
        db,
        file,
        **changes,
    )


@router.delete("/{file_id}", status_code=204)
async def remove_file(
    file_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    file = await file_repo.get_file(
        db,
        file_id,
        current_user.id,
    )

    if file is None:
        raise HTTPException(status_code=404, detail="File not found")

    await file_repo.delete_file(db, file)


@router.post("/upload-url", response_model=UploadResponse)
async def create_upload_url(
    payload: UploadRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    pending_upload, upload_url = await request_file_upload(
        db,
        current_user,
        payload,
    )

    return UploadResponse(
        upload_id=pending_upload.id,
        upload_url=upload_url,
        expires_at=pending_upload.expires_at,
    )


@router.post("/confirm-upload", response_model=FileRead)
async def confirm_upload(
    payload: ConfirmUploadRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await confirm_file_upload(
        db,
        current_user,
        payload.upload_id,
    )



@router.get("/{file_id}/download-url")
async def get_download_url(
    file_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    download_url = await create_file_download_url(
        db,
        current_user,
        file_id,
    )

    return {
        "download_url": download_url,
        "expires_in": 600,
    }


@router.get("/{file_id}/preview-url")
async def get_preview_url(
    file_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    preview_url = await create_file_preview_url(
        db,
        current_user,
        file_id,
    )

    return {
        "preview_url": preview_url,
        "expires_in": 3600,
    }