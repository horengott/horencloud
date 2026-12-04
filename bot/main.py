import asyncio
import logging
import os
from dotenv import load_dotenv
from aiogram import Bot, Dispatcher, types
from aiogram.filters import CommandStart
from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton, WebAppInfo

load_dotenv()

BOT_TOKEN = os.getenv('BOT_TOKEN')
WEBAPP_URL = os.getenv('WEBAPP_URL')

if not BOT_TOKEN:
    raise ValueError('bot token isnt in env')

bot = Bot(token=BOT_TOKEN)
dp = Dispatcher()


@dp.message(CommandStart())
async def start_handler(message: types.Message):
    keyboard = InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text='open horencloud 📁',
                    web_app=WebAppInfo(url=WEBAPP_URL)
                )
            ]
        ]
    )
    await message.answer(f"Hey {message.from_user.first_name}! Welcome to horencloud.\nYour personal cloud for photos and files is ready. ☁️\nTap the button below to open your storage! 🫆")
    await message.answer_sticker(sticker='CAACAgIAAxkBAAESS-drExvMNGVUU2vmdgS-YRetXkUDXgACiRoAAsPgIUh3WQaE0hXTwD0E', reply_markup=keyboard)


async def main():
    logging.basicConfig(level=logging.INFO)
    await bot.delete_webhook(drop_pending_updates=True)
    await dp.start_polling(bot)


if __name__ == '__main__':
    asyncio.run(main())