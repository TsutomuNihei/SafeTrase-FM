@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 22.9 or newer, then open this file again. & pause & exit /b 1)
echo Keep this window open during the demonstration.
echo Open the local or same-Wi-Fi address printed below.
node --env-file-if-exists=.env server/local.mjs
if errorlevel 1 pause
