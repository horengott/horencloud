import uuid

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    String,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base

from datetime import datetime, timezone

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from app.models.folder import Folder
    from app.models.user import User


class File(Base):
    __tablename__ = "files"

    __table_args__ = (
        ForeignKeyConstraint(
            ["folder_id", "user_id"],
            ["folders.id", "folders.user_id"],
            ondelete="CASCADE",
            name="fk_files_folder_owner",
        ),

        UniqueConstraint(
            "object_key",
            name="uq_files_object_key",
        ),

        CheckConstraint(
            "size >= 0",
            name="ck_files_size_nonnegative",
        ),

        Index(
            "ix_files_user_folder_created",
            "user_id",
            "folder_id",
            "created_at",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(),
        primary_key=True,
        default=uuid.uuid4,
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(),
        ForeignKey("users.id", ondelete="CASCADE"),
    )

    folder_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid())

    name: Mapped[str] = mapped_column(String(255))

    object_key: Mapped[str] = mapped_column(
        String(512),
        unique=True,
    )

    mime_type: Mapped[str] = mapped_column(String(127))

    size: Mapped[int] = mapped_column(BigInteger)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
    )

    owner: Mapped["User"] = relationship()

    folder: Mapped["Folder | None"] = relationship(
        back_populates="files",
        foreign_keys=[folder_id],
    )
