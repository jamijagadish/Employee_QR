@echo off
cd /d "%~dp0"
set PORT=5500

where node >nul 2>nul
if %errorlevel%==0 (
    echo Starting offline server with Node on http://127.0.0.1:%PORT%
    node server.js
    goto :eof
)

where py >nul 2>nul
if %errorlevel%==0 (
    echo Starting offline server with Python launcher on http://127.0.0.1:%PORT%
    py -m http.server %PORT%
    goto :eof
)

where python >nul 2>nul
if %errorlevel%==0 (
    echo Starting offline server with Python on http://127.0.0.1:%PORT%
    python -m http.server %PORT%
    goto :eof
)

echo Node.js or Python is required to run this app offline.
pause
