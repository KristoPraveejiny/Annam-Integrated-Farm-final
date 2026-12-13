@echo off
REM ---------------------------------------------------------------------------
REM  Public tunnel for the dev site (Vite on 5173).
REM
REM  Everything goes through this one domain: the app a phone opens, and the
REM  /api/* calls Vite proxies on to the backend - which includes the PayHere
REM  IPN callback. A LAN IP cannot be used instead, because PayHere refuses to
REM  start a payment from an unapproved domain ("Unauthorized payment request").
REM
REM  ngrok's free tier drops its session on a flaky connection and does not
REM  always re-bind the endpoint, which shows up as ERR_NGROK_3200 and silently
REM  breaks payment confirmation. The loop below brings it straight back.
REM
REM  Leave this window open while developing. Ctrl+C twice to stop.
REM ---------------------------------------------------------------------------

set DOMAIN=glider-zen-antiquity.ngrok-free.dev
set PORT=5173

:loop
echo.
echo [tunnel] starting ngrok: https://%DOMAIN%  ->  localhost:%PORT%
ngrok http --url=%DOMAIN% %PORT%
echo.
echo [tunnel] ngrok exited. Restarting in 3 seconds... (Ctrl+C to stop)
timeout /t 3 >nul
goto loop
