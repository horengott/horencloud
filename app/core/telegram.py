import hashlib
import hmac
import json
import time

from urllib.parse import parse_qsl

from fastapi import HTTPException, status

from app.core.config import settings


def validate_telegram_init_data(
    init_data: str,
    max_age: int = 86400,
) -> dict:
    try:
        parsed_data = dict(parse_qsl(
            init_data,
            keep_blank_values=True,
        ))

        received_hash = parsed_data.pop("hash")

        data_check_string = "\n".join(
            f"{key}={value}"
            for key, value in sorted(parsed_data.items())
        )

        secret_key = hmac.new(
            key=b"WebAppData",
            msg=settings.BOT_TOKEN.encode(),
            digestmod=hashlib.sha256,
        ).digest()

        calculated_hash = hmac.new(
            key=secret_key,
            msg=data_check_string.encode(),
            digestmod=hashlib.sha256,
        ).hexdigest()

        if not hmac.compare_digest(
            calculated_hash,
            received_hash,
        ):
            raise ValueError("invalid telegram signature")

        auth_date = int(parsed_data["auth_date"])

        if time.time() - auth_date > max_age:
            raise ValueError("telegram authentication expired")

        user_data = json.loads(parsed_data["user"])

        return user_data

    except (KeyError, ValueError, TypeError, json.JSONDecodeError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="invalid or expired telegram authentication data",
        )