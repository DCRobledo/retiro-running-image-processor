@echo off
title Retiro Running - Photo Pipeline
color 0B

echo.
echo  ========================================
echo   Retiro Running - Photo Pipeline
echo  ========================================
echo.

:: Check if Node.js is installed
where node >nul 2>nul
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Node.js is not installed!
    echo.
    echo Please install Node.js from: https://nodejs.org/
    echo Download the LTS version and run the installer.
    echo.
    pause
    exit /b 1
)

echo [OK] Node.js found: 
node --version

:: Check if pnpm is installed, if not use npm
where pnpm >nul 2>nul
if %ERRORLEVEL% neq 0 (
    echo [INFO] pnpm not found, using npm instead...
    set PKG_MANAGER=npm
) else (
    echo [OK] pnpm found
    set PKG_MANAGER=pnpm
)

:: Navigate to script directory
cd /d "%~dp0"
echo [OK] Working directory: %cd%

:: Check if node_modules exists
if not exist "node_modules" (
    echo.
    echo [INFO] Installing dependencies... This may take a few minutes.
    echo.
    %PKG_MANAGER% install
    if %ERRORLEVEL% neq 0 (
        echo [ERROR] Failed to install dependencies!
        pause
        exit /b 1
    )
    echo.
    echo [OK] Dependencies installed successfully!
) else (
    echo [OK] Dependencies already installed
)

:: Check for .env.local
if not exist ".env.local" (
    echo.
    echo [WARNING] No .env.local file found!
    echo.
    if exist ".env.example" (
        echo Creating .env.local from .env.example...
        copy ".env.example" ".env.local" >nul
        echo.
        echo [IMPORTANT] Please edit .env.local and add your API keys:
        echo   - OPENAI_API_KEY: Required for AI filtering
        echo   - BLOB_READ_WRITE_TOKEN: Required for image storage
        echo.
        echo Opening .env.local for editing...
        notepad ".env.local"
        echo.
        echo After adding your API keys, save the file and press any key to continue...
        pause >nul
    ) else (
        echo [ERROR] No .env.example file found!
        echo Please create a .env.local file with your API keys.
        pause
        exit /b 1
    )
) else (
    echo [OK] Environment file found
)

echo.
echo  ========================================
echo   Starting the application...
echo  ========================================
echo.
echo The app will open in your browser automatically.
echo To stop the server, close this window or press Ctrl+C.
echo.

:: Wait a moment then open browser
start "" timeout /t 5 /nobreak >nul ^& start http://localhost:3000

:: Start the development server
%PKG_MANAGER% run dev
