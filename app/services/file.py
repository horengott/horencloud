from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

from botocore.exceptions import ClientError
from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.file import File
from app.models.user import User
from app.repositories import folder as folder_repo
from app.repositories import pending_upload as pending_upload_repo
from app.repositories import file as file_repo

from app.storage.r2 import generate_download_url
from app.storage.r2 import generate_preview_url

from app.schemas.file import UploadRequest
from app.storage.r2 import (
    generate_upload_url,
    get_object_metadata,
    delete_object,
)


UPLOAD_URL_TTL_SECONDS = 600 
MAX_UPLOAD_SIZE_BYTES = 100 * 1024 * 1024  


async def request_file_upload(
    db: AsyncSession,
    current_user: User,
    payload: UploadRequest,
):
    """
    prepare uploading and generate url for r2, the file isnt in db yet
    """

    filename = payload.filename.strip()
    content_type = payload.content_type.strip()

    if not filename or not content_type:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Filename and content type are required",
        )

    if payload.size > MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="File exceeds the maximum allowed size",
        )

    if payload.folder_id is not None:
        folder = await folder_repo.get_folder(
            db,
            payload.folder_id,
            current_user.id,
        )

        if folder is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Destination folder not found",
            )

    object_key = f"users/{current_user.id}/{uuid4().hex}"

    expires_at = datetime.now(timezone.utc) + timedelta(
        seconds=UPLOAD_URL_TTL_SECONDS
    )

    upload_url = generate_upload_url(
        object_key=object_key,
        content_type=content_type,
        expires_in=UPLOAD_URL_TTL_SECONDS,
    )

    pending_upload = await pending_upload_repo.create_pending_upload(
        db,
        user_id=current_user.id,
        folder_id=payload.folder_id,
        filename=filename,
        object_key=object_key,
        content_type=content_type,
        size=payload.size,
        expires_at=expires_at,
    )

    return pending_upload, upload_url


async def confirm_file_upload(
    db: AsyncSession,
    current_user: User,
    upload_id: UUID,
) -> File:
    """
    check if the file exists in r2, so register it in db
    """

    pending_upload = await pending_upload_repo.get_pending_upload(
        db,
        upload_id,
        current_user.id,
    )

    if pending_upload is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="pending upload not found",
        )

    try:
        metadata = await get_object_metadata(pending_upload.object_key)

    except ClientError as exc:
        error_code = exc.response.get("Error", {}).get("Code", "")

        if error_code in {"404", "NoSuchKey", "NotFound"}:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="file hasnt been uploaded to storage",
            )

        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="cant verify the uploaded file in storage",
        )

    actual_size = metadata.get("ContentLength")
    actual_content_type = metadata.get("ContentType")

    if actual_size != pending_upload.size:
        await delete_object(pending_upload.object_key)
        await pending_upload_repo.delete_pending_upload(db, pending_upload)

        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="uploaded file size doesnt match the declared size",
        )

    if actual_content_type != pending_upload.content_type:
        await delete_object(pending_upload.object_key)
        await pending_upload_repo.delete_pending_upload(db, pending_upload)

        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="uploaded file content type doesnt match",
        )

    file = File(
        user_id=pending_upload.user_id,
        folder_id=pending_upload.folder_id,
        name=pending_upload.filename,
        object_key=pending_upload.object_key,
        mime_type=actual_content_type,
        size=actual_size,
    )

    db.add(file)

    await db.delete(pending_upload)
    await db.commit()
    await db.refresh(file)

    return file


async def create_file_download_url(
    db: AsyncSession,
    current_user: User,
    file_id: UUID,
) -> str:
    file = await file_repo.get_file(
        db,
        file_id,
        current_user.id,
    )

    if file is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="file not found",
        )

    return generate_download_url(
        object_key=file.object_key,
        filename=file.name,
        content_type=file.mime_type,
        expires_in=600,
    )


async def create_file_preview_url(db, current_user, file_id):
    file = await file_repo.get_file(
        db,
        file_id,
        current_user.id,
    )

    if file is None:
        raise HTTPException(
            status_code=404,
            detail="file not found",
        )

    if not file.mime_type.startswith("image/"):
        raise HTTPException(
            status_code=415,
            detail="preview is only available for images",
        )

    return generate_preview_url(
        object_key=file.object_key,
        content_type=file.mime_type,
        expires_in=3600,
    )

async def delete_user_file(
    db: AsyncSession,
    current_user: User,
    file_id: UUID,
) -> None:
    """
    delete object from r2 and then remove it from db
    """

    file = await file_repo.get_file(
        db,
        file_id,
        current_user.id,
    )

    if file is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="file not found",
        )

    try:
        await delete_object(file.object_key)

    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="cant delete file from storage",
        ) from exc

    await file_repo.delete_file(db, file)

