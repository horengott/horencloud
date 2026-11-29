
import asyncio

from app.storage.r2 import check_bucket_connection


async def main():
    try:
        await check_bucket_connection()
        print("connected, ok")

    except Exception:
        print("not connected")
        raise


if __name__ == "__main__":
    asyncio.run(main())
