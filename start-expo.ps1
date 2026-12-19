# Self-detecting configuration and launching script for IPO Mint on Expo Go
# Run this script using PowerShell

$ErrorActionPreference = "Stop"

Write-Host "=============================================" -ForegroundColor Cyan
Write-Host "        IPO Mint Launcher for Expo Go        " -ForegroundColor Cyan
Write-Host "=============================================" -ForegroundColor Cyan

# 1. Detect local IPv4 Address
Write-Host "Scanning local network interfaces..." -ForegroundColor Yellow

# Detect the active internet interface (connected to the hotspot) using the default gateway route
$gateway = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Select-Object -First 1
$localIP = $null

if ($gateway) {
    $localIP = (Get-NetIPAddress -InterfaceIndex $gateway.InterfaceIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Select-Object -First 1).IPAddress
}

# Fallback 1: Wi-Fi or Ethernet interface
if (-not $localIP) {
    $localIP = (Get-NetIPAddress -InterfaceAlias 'Wi-Fi', 'Ethernet' -AddressFamily IPv4 -ErrorAction SilentlyContinue | Select-Object -First 1).IPAddress
}

# Fallback 2: Any non-loopback, non-APIPA IPv4 address
if (-not $localIP) {
    $localIP = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" } | Select-Object -First 1).IPAddress
}

if ($localIP) {
    if ($localIP -is [array]) {
        $localIP = $localIP[0]
    }
    $localIP = $localIP.ToString().Trim()
}

if (-not $localIP) {
    $localIP = "127.0.0.1"
    Write-Host "[!] Could not detect active Wi-Fi or Ethernet IP. Falling back to localhost." -ForegroundColor Red
} else {
    Write-Host "[+] Detected local IP: $localIP" -ForegroundColor Green
}

# 2. Clean up any existing processes holding port 5000 (API Server) or 8081 (Metro)
Write-Host "Checking for stale background processes holding ports 5000 and 8081..." -ForegroundColor Yellow
Get-NetTCPConnection -LocalPort 5000 -ErrorAction SilentlyContinue | ForEach-Object {
    if ($_.OwningProcess -ne 0 -and $_.OwningProcess -ne $PID) {
        Write-Host "Killing stale process ($($_.OwningProcess)) on port 5000..." -ForegroundColor Red
        Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue
    }
}
Get-NetTCPConnection -LocalPort 8081 -ErrorAction SilentlyContinue | ForEach-Object {
    if ($_.OwningProcess -ne 0 -and $_.OwningProcess -ne $PID) {
        Write-Host "Killing stale process ($($_.OwningProcess)) on port 8081..." -ForegroundColor Red
        Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue
    }
}

# 3. Update .env configuration
$envPath = Join-Path $PSScriptRoot ".env"
$utf8NoBom = [System.Text.UTF8Encoding]::new($false)

if (Test-Path $envPath) {
    $envContent = [System.IO.File]::ReadAllText($envPath, [System.Text.Encoding]::UTF8)
    
    # Helper to update or append variables in .env
    function Update-Or-Append {
        param(
            [ref]$contentRef,
            [string]$varName,
            [string]$varVal
        )
        $pattern = "(?m)^$varName=.*$"
        $newLine = "$varName=$varVal"
        if ($contentRef.Value -match $pattern) {
            $oldLine = $Matches[0]
            if ($oldLine -ne $newLine) {
                Write-Host "Updating $varName in .env from '$oldLine' to '$newLine'..." -ForegroundColor Yellow
                $contentRef.Value = $contentRef.Value.Replace($oldLine, $newLine)
            } else {
                Write-Host "[+] $varName in .env is already up to date: $newLine" -ForegroundColor Green
            }
        } else {
            Write-Host "[-] $varName not found in .env. Appending to file..." -ForegroundColor Yellow
            $contentRef.Value += "`r`n$newLine`r`n"
        }
    }

    $envContentRef = [ref]$envContent
    
    # 1. Safely construct URLs using braces to isolate the variable from the colon
    $targetApiUrl = "http://${localIP}:5000"
    $targetExpoUrl = "http://${localIP}:5000"

    Write-Host "DEBUG: localIP is '$localIP'" -ForegroundColor Magenta
    Write-Host "DEBUG: target value is '$targetApiUrl'" -ForegroundColor Magenta

    # 2. Add validation before writing to .env
    if ($targetApiUrl -notmatch "^https?://[0-9a-zA-Z.-]+:[0-9]+$") {
        Write-Host "CRITICAL LAUNCHER ERROR: Constructed URL '$targetApiUrl' is malformed! Refusing to update .env." -ForegroundColor Red
        Exit 1
    }

    Update-Or-Append $envContentRef "PORT" "5000"
    Update-Or-Append $envContentRef "API_BASE_URL" $targetApiUrl
    Update-Or-Append $envContentRef "EXPO_PUBLIC_API_URL" $targetExpoUrl

    [System.IO.File]::WriteAllText($envPath, $envContentRef.Value, $utf8NoBom)
    Write-Host "[+] Root .env successfully updated." -ForegroundColor Green

    # Update Mobile .env (artifacts/mobile/.env)
    $mobileEnvPath = Join-Path $PSScriptRoot "artifacts\mobile\.env"
    if (Test-Path $mobileEnvPath) {
        $mobileContent = [System.IO.File]::ReadAllText($mobileEnvPath, [System.Text.Encoding]::UTF8)
        $mobileContentRef = [ref]$mobileContent
        Update-Or-Append $mobileContentRef "EXPO_PUBLIC_API_URL" $targetExpoUrl
        [System.IO.File]::WriteAllText($mobileEnvPath, $mobileContentRef.Value, $utf8NoBom)
        Write-Host "[+] Mobile app .env successfully updated." -ForegroundColor Green
    } else {
        Write-Host "[!] Mobile app .env file not found in $mobileEnvPath" -ForegroundColor Red
    }
} else {
    Write-Host "[!] Root .env file not found in $PSScriptRoot" -ForegroundColor Red
}

# 3. Connection Mode Selection
Write-Host ""
Write-Host "Select Expo connection mode:" -ForegroundColor Yellow
Write-Host "  1. LAN (Default - Recommended if your phone is on the same Wi-Fi)"
Write-Host "  2. Tunnel (Uses ngrok - Best if Wi-Fi isolation is enabled or using cellular data)"
Write-Host "  3. Localhost (Best for iOS Simulator / Android Emulator on this PC)"
Write-Host "  4. Offline (Local package serving only)"
Write-Host ""

$choice = ""
try {
    $choice = Read-Host "Enter option (1-4, defaults to 1)"
} catch {
    $choice = "1"
}
$expoArgs = ""

switch ($choice) {
    "2" {
        $expoArgs = "--tunnel"
        Write-Host "[*] Starting Expo with tunnel..." -ForegroundColor Yellow
    }
    "3" {
        $expoArgs = "--localhost"
        Write-Host "[*] Starting Expo on localhost..." -ForegroundColor Yellow
    }
    "4" {
        $expoArgs = "--offline"
        Write-Host "[*] Starting Expo offline..." -ForegroundColor Yellow
    }
    Default {
        $expoArgs = ""
        Write-Host "[*] Starting Expo on LAN..." -ForegroundColor Yellow
    }
}

# 4. Start API Server in separate window
Write-Host ""
Write-Host "[1/2] Starting API Backend Server in new window..." -ForegroundColor Cyan
Start-Process cmd -ArgumentList "/k", "pnpm --filter @workspace/api-server run dev"

# 5. Start Expo Mobile Server in current window
Write-Host "[2/2] Starting Expo Server..." -ForegroundColor Cyan
Write-Host "Scan the QR code printed below using the Expo Go app on your phone." -ForegroundColor Yellow
Write-Host "Press Ctrl+C to stop both servers." -ForegroundColor Gray
Write-Host ""

# Run Expo packager
pnpm --filter @workspace/mobile exec expo start $expoArgs
