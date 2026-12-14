#!/usr/bin/env bash

# fastapi
uvicorn app.main:app --host 0.0.0.0 --port 8000 &
API_PID=$!

# tg bot
python -m bot.main &
BOT_PID=$!

# if caches errs
trap 'kill "$API_PID" "$BOT_PID" 2>/dev/null || true' EXIT
trap 'exit 143' TERM
trap 'exit 130' INT

wait -n "$API_PID" "$BOT_PID"

exit 1