@echo off
setlocal enabledelayedexpansion

echo =============================================
echo        IPO Mint Launcher for Expo Go
echo =============================================
echo.

:: 1. Clean up port 5000 and 8081
echo Checking and clearing ports 5000 and 8081...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :5000') do (
    echo Killing process %%a using port 5000...
    taskkill /f /pid %%a >nul 2>&1
)
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :8081') do (
    echo Killing process %%a using port 8081...
    taskkill /f /pid %%a >nul 2>&1
)

:: 2. Auto-detect local IP via PowerShell and update .env
echo Scanning network for local IP...
for /f "usebackq tokens=*" %%i in (`powershell -NoProfile -ExecutionPolicy Bypass -Command "(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1).IPAddress"`) do (
    set "LOCAL_IP=%%i"
)

if not defined LOCAL_IP (
    set "LOCAL_IP=127.0.0.1"
    echo [!] Could not detect active LAN IP. Defaulting to localhost.
) else (
    echo [+] Detected IP: !LOCAL_IP!
)

:: 3. Select connection mode
echo.
echo Select connection mode for Expo Go:
echo   1. LAN (Default - Phone and PC must be on same Wi-Fi)
echo   2. Tunnel (Uses ngrok - Use if Wi-Fi has isolation or using cellular data)
echo.
set /p CHOICE="Enter choice [1-2, default 1]: "

set "EXPO_ARGS="
if "%CHOICE%"=="2" (
    set "EXPO_ARGS=--tunnel"
    echo [*] Starting Expo with Tunnel mode...
) else (
    echo [*] Starting Expo with LAN mode...
)

echo.
echo [1/2] Starting API Backend Server in new window...
start cmd /k "pnpm --filter @workspace/api-server run dev"

timeout /t 2 >nul

echo [2/2] Starting Expo Server (QR Code will appear below)...
pnpm --filter @workspace/mobile exec expo start %EXPO_ARGS%

pause