import os
from dotenv import load_dotenv
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import DeclarativeBase

load_dotenv()

DATABASE_URL = os.getenv('DB_URL')

if not DATABASE_URL:
    raise ValueError('db url isnt in env')

SQL_ECHO = os.getenv('SQL_ECHO', '').strip().lower() in {'1', 'true', 'yes', 'on'}

engine = create_async_engine(DATABASE_URL, pool_pre_ping=True, pool_recycle=300, echo=SQL_ECHO)

async_session_maker = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False,
)

class Base(DeclarativeBase):
    pass

async def get_db():
    async with async_session_maker() as session:
        try:
            yield session
        finally:
            await session.close()