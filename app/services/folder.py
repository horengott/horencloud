from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User

from app.repositories import folder as folder_repo
from app.repositories import file as file_repo

from app.storage.r2 import delete_object


async def update_user_folder(
    db: AsyncSession,
    current_user: User,
    folder_id: UUID,
    changes: dict,
):
    """
    update folder, validating ownership, hierarchy and cover image
    """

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


    if "name" in changes:
        name = changes["name"].strip()

        if not name:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="folder name cant be empty",
            )

        changes["name"] = name


    if "parent_id" in changes:
        parent_id = changes["parent_id"]

        if parent_id is not None:
            parent = await folder_repo.get_folder(
                db,
                parent_id,
                current_user.id,
            )

            if parent is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="parent folder not found",
                )

            descendant_ids = await folder_repo.get_descendant_folder_ids(
                db,
                folder.id,
                current_user.id,
            )

            if parent_id in descendant_ids:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        "folder cant be moved inside itself "
                        "or one of its subfolders"
                    ),
                )


    if "cover_file_id" in changes:
        cover_file_id = changes["cover_file_id"]

        if cover_file_id is not None:
            cover_file = await file_repo.get_file(
                db,
                cover_file_id,
                current_user.id,
            )

            if cover_file is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="cover file not found",
                )

            if not cover_file.mime_type.startswith("image/"):
                raise HTTPException(
                    status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                    detail="folder cover must be image",
                )


    return await folder_repo.update_folder(
        db,
        folder,
        **changes,
    )


async def delete_user_folder(
    db: AsyncSession,
    current_user: User,
    folder_id: UUID,
) -> None:
    """
    delete folder, all its subobjects and their r2 objects
    """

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

    folder_ids = await folder_repo.get_descendant_folder_ids(
        db,
        folder.id,
        current_user.id,
    )

    files = await file_repo.get_files_in_folders(
        db,
        current_user.id,
        folder_ids,
    )

    for file in files:
        try:
            await delete_object(file.object_key)

        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=(
                    "cant delete all folder contents from storage "
                    "db records were preserved, retry the operation"
                ),
            ) from exc

    await folder_repo.delete_folder(db, folder)
