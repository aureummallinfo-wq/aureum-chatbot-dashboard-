@echo off
title Aureum Dify Status
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0dify-v1.20.0\Get-AureumDifyStatus.ps1"
set "RESULT=%ERRORLEVEL%"
echo.
pause
exit /b %RESULT%
