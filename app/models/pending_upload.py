import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    String,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base


class PendingUpload(Base):
    __tablename__ = "pending_uploads"

    __table_args__ = (
        ForeignKeyConstraint(
            ["folder_id", "user_id"],
            ["folders.id", "folders.user_id"],
            ondelete="CASCADE",
            name="fk_pending_uploads_folder_owner",
        ),

        CheckConstraint(
            "size > 0",
            name="ck_pending_uploads_size_positive",
        ),

        Index(
            "ix_pending_uploads_user_expires",
            "user_id",
            "expires_at",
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
        Uuid(),
    )

    filename: Mapped[str] = mapped_column(
        String(255),
    )

    object_key: Mapped[str] = mapped_column(
        String(512),
        unique=True,
    )

    content_type: Mapped[str] = mapped_column(
        String(127),
    )

    size: Mapped[int] = mapped_column(
        BigInteger,
    )

    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
    )
