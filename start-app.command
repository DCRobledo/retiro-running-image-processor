#!/bin/bash

# Retiro Running - Photo Pipeline Launcher
# Double-click this file to start the application

# Colors for terminal output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

clear
echo ""
echo -e "${CYAN}========================================"
echo "  Retiro Running - Photo Pipeline"
echo -e "========================================${NC}"
echo ""

# Navigate to the script's directory
cd "$(dirname "$0")"
echo -e "${GREEN}[OK]${NC} Working directory: $(pwd)"

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo ""
    echo -e "${RED}[ERROR] Node.js is not installed!${NC}"
    echo ""
    echo "Please install Node.js from: https://nodejs.org/"
    echo "Download the LTS version and run the installer."
    echo ""
    echo "Alternatively, if you have Homebrew installed, run:"
    echo "  brew install node"
    echo ""
    read -p "Press Enter to exit..."
    exit 1
fi

echo -e "${GREEN}[OK]${NC} Node.js found: $(node --version)"

# Check if pnpm is installed, if not use npm
if command -v pnpm &> /dev/null; then
    PKG_MANAGER="pnpm"
    echo -e "${GREEN}[OK]${NC} pnpm found"
else
    PKG_MANAGER="npm"
    echo -e "${YELLOW}[INFO]${NC} pnpm not found, using npm instead..."
fi

# Check if node_modules exists
if [ ! -d "node_modules" ]; then
    echo ""
    echo -e "${YELLOW}[INFO]${NC} Installing dependencies... This may take a few minutes."
    echo ""
    $PKG_MANAGER install
    if [ $? -ne 0 ]; then
        echo -e "${RED}[ERROR] Failed to install dependencies!${NC}"
        read -p "Press Enter to exit..."
        exit 1
    fi
    echo ""
    echo -e "${GREEN}[OK]${NC} Dependencies installed successfully!"
else
    echo -e "${GREEN}[OK]${NC} Dependencies already installed"
fi

# Check for .env.local
if [ ! -f ".env.local" ]; then
    echo ""
    echo -e "${YELLOW}[WARNING] No .env.local file found!${NC}"
    echo ""
    if [ -f ".env.example" ]; then
        echo "Creating .env.local from .env.example..."
        cp ".env.example" ".env.local"
        echo ""
        echo -e "${YELLOW}[IMPORTANT]${NC} Please edit .env.local and add your API keys:"
        echo "  - OPENAI_API_KEY: Required for AI filtering"
        echo "  - BLOB_READ_WRITE_TOKEN: Required for image storage"
        echo ""
        
        # Try to open with default text editor
        if command -v open &> /dev/null; then
            echo "Opening .env.local for editing..."
            open -t ".env.local"
        fi
        
        echo ""
        read -p "After adding your API keys, save the file and press Enter to continue..."
    else
        echo -e "${RED}[ERROR] No .env.example file found!${NC}"
        echo "Please create a .env.local file with your API keys."
        read -p "Press Enter to exit..."
        exit 1
    fi
else
    echo -e "${GREEN}[OK]${NC} Environment file found"
fi

echo ""
echo -e "${CYAN}========================================"
echo "  Starting the application..."
echo -e "========================================${NC}"
echo ""
echo "The app will open in your browser automatically."
echo "To stop the server, close this window or press Ctrl+C."
echo ""

# Open browser after a short delay (in background)
(sleep 5 && open "http://localhost:3000") &

# Start the development server
$PKG_MANAGER run dev
