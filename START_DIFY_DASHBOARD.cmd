@echo off
title Aureum Dify Dashboard
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0dify-v1.20.0\Start-AureumDify.ps1"
set "RESULT=%ERRORLEVEL%"
echo.
if not "%RESULT%"=="0" echo Dify startup did not complete. Review the message above.
pause
exit /b %RESULT%
