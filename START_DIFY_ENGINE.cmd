@echo off
title Aureum Private AI Engine
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0dify-v1.20.0\Start-AureumDify.ps1"
set "RESULT=%ERRORLEVEL%"
echo.
if not "%RESULT%"=="0" echo The private AI engine did not start. Review the message above.
pause
exit /b %RESULT%
