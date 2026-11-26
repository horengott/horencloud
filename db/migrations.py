from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine


MIGRATIONS = (
    "ALTER TABLE folders ADD COLUMN IF NOT EXISTS cover_url VARCHAR(512)",
)


async def run_migrations(engine: AsyncEngine) -> None:
    async with engine.begin() as conn:
        for statement in MIGRATIONS:
            await conn.execute(text(statement))
