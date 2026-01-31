#!/bin/bash
# NormCode Server Startup Script

cd "$(dirname "$0")"

# Check Python
if ! command -v python3 &> /dev/null; then
    echo "Error: Python 3 not found"
    exit 1
fi

# Install dependencies if needed
if ! python3 -c "import fastapi" 2>/dev/null; then
    echo "Installing dependencies..."
    pip3 install -r requirements.txt
fi

# Copy settings template if settings don't exist
if [ ! -f "data/config/settings.yaml" ]; then
    cp data/config/settings.yaml.template data/config/settings.yaml
    echo "Created settings.yaml from template"
    echo "Edit data/config/settings.yaml to add your API keys"
fi

# Start server
echo "Starting NormCode Server..."
python3 launch.py --quick "$@"
