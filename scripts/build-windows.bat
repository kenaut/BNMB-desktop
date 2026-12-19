@echo off
setlocal
cd /d "%~dp0.."

echo [BNMB] Checking Node.js...
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Install Node.js 20+ first.
  exit /b 1
)

echo [BNMB] Checking Rust...
where cargo >nul 2>nul
if errorlevel 1 (
  echo Rust not found. Install Rust stable first.
  exit /b 1
)

echo [BNMB] Installing dependencies...
call npm ci
if errorlevel 1 exit /b 1

echo [BNMB] Building Windows installers (NSIS + MSI)...
call npm run tauri build -- --bundles nsis,msi
if errorlevel 1 exit /b 1

echo.
echo [BNMB] Done. Installers are in:
echo   src-tauri\target\release\bundle\nsis
echo   src-tauri\target\release\bundle\msi
endlocal
