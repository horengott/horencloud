import asyncio

import boto3
from botocore.config import Config

from app.core.config import settings

from urllib.parse import quote


s3_client = boto3.client(
    service_name="s3",
    endpoint_url=settings.ENDPOINT_URL,
    aws_access_key_id=settings.R2_ACCESS_KEY_ID,
    aws_secret_access_key=settings.R2_SECRET_ACCESS_KEY,
    region_name="auto",
    config=Config(
        signature_version="s3v4",
        retries={
            "max_attempts": 3,
            "mode": "standard",
        },
    ),
)


def generate_upload_url(
    object_key: str,
    content_type: str,
    expires_in: int = 600,
) -> str:
    """
    generates a presigned URL for uploading an object
    """

    return s3_client.generate_presigned_url(
        ClientMethod="put_object",
        Params={
            "Bucket": settings.BUCKET_NAME,
            "Key": object_key,
            "ContentType": content_type,
        },
        ExpiresIn=expires_in,
    )


def generate_download_url(
    object_key: str,
    filename: str,
    content_type: str,
    expires_in: int = 600,
) -> str:
    """
    generates presigned url for downloading an object
    """

    safe_filename = (
        filename
        .replace("\r", "")
        .replace("\n", "")
        .replace("/", "_")
        .replace("\\", "_")
        .replace('"', "'")
    )

    ascii_filename = (
        safe_filename.encode("ascii", "ignore")
        .decode("ascii")
        .strip()
        or "download"
    )

    encoded_filename = quote(safe_filename, safe="")

    content_disposition = (
        f'attachment; filename="{ascii_filename}"; '
        f"filename*=UTF-8''{encoded_filename}"
    )

    return s3_client.generate_presigned_url(
        ClientMethod="get_object",
        Params={
            "Bucket": settings.BUCKET_NAME,
            "Key": object_key,
            "ResponseContentType": content_type,
            "ResponseContentDisposition": content_disposition,
        },
        ExpiresIn=expires_in,
    )


async def get_object_metadata(object_key: str) -> dict:
    """
    contains metadata of an object in r2
    """

    return await asyncio.to_thread(
        s3_client.head_object,
        Bucket=settings.BUCKET_NAME,
        Key=object_key,
    )


async def delete_object(object_key: str) -> None:
    """
    deletes an object from r2
    """

    await asyncio.to_thread(
        s3_client.delete_object,
        Bucket=settings.BUCKET_NAME,
        Key=object_key,
    )


async def check_bucket_connection() -> bool:
    """
    checks if the app can access the bucket
    """

    await asyncio.to_thread(
        s3_client.head_bucket,
        Bucket=settings.BUCKET_NAME,
    )

    return True


def generate_preview_url(
    object_key: str,
    content_type: str,
    expires_in: int = 3600,
) -> str:
    """
    generates presigned url for displaying image inline
    """

    return s3_client.generate_presigned_url(
        ClientMethod="get_object",
        Params={
            "Bucket": settings.BUCKET_NAME,
            "Key": object_key,
            "ResponseContentType": content_type,
            "ResponseContentDisposition": "inline",
        },
        ExpiresIn=expires_in,
    )