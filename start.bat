@echo off
REM NormCode Server Startup Script

cd /d "%~dp0"

REM Check Python
python --version >nul 2>&1
if errorlevel 1 (
    echo Error: Python not found
    exit /b 1
)

REM Install dependencies if needed
python -c "import fastapi" >nul 2>&1
if errorlevel 1 (
    echo Installing dependencies...
    pip install -r requirements.txt
)

REM Copy settings template if settings don't exist
if not exist "data\config\settings.yaml" (
    copy "data\config\settings.yaml.template" "data\config\settings.yaml"
    echo Created settings.yaml from template
    echo Edit data\config\settings.yaml to add your API keys
)

REM Start server
echo Starting NormCode Server...
python launch.py --quick %*
