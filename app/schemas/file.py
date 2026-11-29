
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class FileUpdate(BaseModel):
    name: str | None = Field(
        default=None,
        min_length=1,
        max_length=255,
    )
    folder_id: UUID | None = None


class FileRead(BaseModel):
    id: UUID
    user_id: UUID
    folder_id: UUID | None
    name: str
    object_key: str
    mime_type: str
    size: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class UploadRequest(BaseModel):
    filename: str = Field(
        min_length=1,
        max_length=255,
    )

    content_type: str = Field(
        min_length=1,
        max_length=127,
    )

    size: int = Field(
        gt=0,
    )

    folder_id: UUID | None = None


class UploadResponse(BaseModel):
    upload_id: UUID
    upload_url: str
    expires_at: datetime


class ConfirmUploadRequest(BaseModel):
    upload_id: UUID
