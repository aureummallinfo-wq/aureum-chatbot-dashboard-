@echo off
setlocal EnableExtensions

title Aureum Dify - Install WSL and Docker Desktop

set "INSTALLER=%~dp0Docker Desktop Installer.exe"
set "WSL_SCRIPT=%~dp0Install-WslForDify.ps1"
set "LOG=%~dp0DIFY_PREREQUISITES_INSTALL.log"

echo.
echo ============================================================
echo   Aureum Dify prerequisites
echo   1. Enable Microsoft WSL 2
echo   2. Install Docker Desktop for this Windows user
echo ============================================================
echo.

if not exist "%INSTALLER%" (
  echo ERROR: Docker Desktop Installer.exe was not found beside this launcher.
  pause
  exit /b 2
)

if not exist "%WSL_SCRIPT%" (
  echo ERROR: Install-WslForDify.ps1 was not found beside this launcher.
  pause
  exit /b 3
)

echo Verifying the Docker installer signature...
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$s=Get-AuthenticodeSignature -LiteralPath '%INSTALLER%'; if ($s.Status -ne 'Valid' -or $s.SignerCertificate.Subject -notmatch 'CN=Docker Inc') { Write-Error 'The Docker installer signature is not valid or is not signed by Docker Inc.'; exit 1 }; Write-Host 'Verified: signed by Docker Inc.'"
if errorlevel 1 (
  echo.
  echo ERROR: Installer verification failed. Installation has been stopped.
  pause
  exit /b 4
)

echo Windows will now request administrator approval to enable WSL 2.
echo Please select Yes in the Windows prompt.
echo.

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$a=@('-NoProfile','-ExecutionPolicy','Bypass','-File','%WSL_SCRIPT%'); $p=Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $a -Wait -PassThru; exit $p.ExitCode"
if errorlevel 1 (
  echo.
  echo ERROR: WSL setup did not complete. No Docker installation was attempted.
  pause
  exit /b 10
)

echo.
echo Installing the verified Docker Desktop package for this Windows user...
echo [%date% %time%] Starting Docker Desktop per-user installation.>>"%LOG%"
start /wait "" "%INSTALLER%" install --user --backend=wsl-2 >>"%LOG%" 2>&1
if errorlevel 1 (
  echo [%date% %time%] Docker Desktop installation returned an error.>>"%LOG%"
  echo.
  echo ERROR: Docker Desktop installation returned an error.
  echo Diagnostic log: "%LOG%"
  pause
  exit /b 20
)

echo [%date% %time%] Docker Desktop installation completed.>>"%LOG%"
echo.
echo Docker Desktop has been installed.
echo IMPORTANT: Restart Windows if requested, then open Docker Desktop and
echo accept its terms. Wait until Docker reports that the engine is running.
echo.
pause
exit /b 0
