@echo off
title Stop Aureum Dify Dashboard
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0dify-v1.20.0\Stop-AureumDify.ps1"
set "RESULT=%ERRORLEVEL%"
echo.
pause
exit /b %RESULT%
