$ErrorActionPreference = 'Stop'

$logPath = Join-Path $PSScriptRoot 'DIFY_PREREQUISITES_INSTALL.log'

function Write-InstallLog([string]$Message) {
    $entry = '[{0:u}] {1}' -f [DateTimeOffset]::Now, $Message
    $entry | Tee-Object -FilePath $logPath -Append | Write-Host
}

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
$isAdministrator = $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

if (-not $isAdministrator) {
    Write-InstallLog 'Administrator approval was not granted.'
    Write-Error 'Administrator approval is required to enable WSL 2.'
    exit 1
}

Write-InstallLog 'Starting WSL 2 installation without an extra Linux distribution.'
& "$env:SystemRoot\System32\wsl.exe" --install --no-distribution 2>&1 |
    Tee-Object -FilePath $logPath -Append | Write-Host
$wslExitCode = $LASTEXITCODE

if ($wslExitCode -ne 0 -and $wslExitCode -ne 3010) {
    Write-InstallLog "Standard WSL installation returned $wslExitCode; retrying with Microsoft's direct web download."
    & "$env:SystemRoot\System32\wsl.exe" --install --no-distribution --web-download 2>&1 |
        Tee-Object -FilePath $logPath -Append | Write-Host
    $wslExitCode = $LASTEXITCODE
    if ($wslExitCode -ne 0 -and $wslExitCode -ne 3010) {
        Write-InstallLog "WSL installation failed with exit code $wslExitCode."
        Write-Error "WSL installation failed with exit code $wslExitCode."
        exit $wslExitCode
    }
}

Write-InstallLog 'WSL setup completed. Windows may require a restart before WSL 2 can run.'
exit 0
