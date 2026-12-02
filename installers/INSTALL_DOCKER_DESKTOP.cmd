@echo off
setlocal
set "INSTALLER=%~dp0Docker Desktop Installer.exe"

if not exist "%INSTALLER%" (
  echo Docker Desktop Installer.exe was not found in this folder.
  pause
  exit /b 1
)

powershell.exe -NoProfile -Command "$signature = Get-AuthenticodeSignature -LiteralPath '%INSTALLER%'; if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notlike '*Docker Inc*') { Write-Error 'The Docker installer signature is not valid.'; exit 1 }"
if errorlevel 1 (
  pause
  exit /b 1
)

echo Installing the verified Docker Desktop package for this Windows user...
"%INSTALLER%" install --user
set "INSTALL_EXIT=%ERRORLEVEL%"

if not "%INSTALL_EXIT%"=="0" (
  echo Docker Desktop installer returned exit code %INSTALL_EXIT%.
  pause
  exit /b %INSTALL_EXIT%
)

echo Docker Desktop installation completed. Open Docker Desktop and finish any Windows virtualization or restart prompt.
pause
