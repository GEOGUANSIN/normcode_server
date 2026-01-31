#!/usr/bin/env python3
"""
NormCode Server Packager

Creates a standalone, deployable server package that can be run on any machine
without needing the full normCode repository.

Usage:
    python scripts/build_server.py                    # Create package in ./dist/
    python scripts/build_server.py -o ~/deploy        # Custom output directory
    python scripts/build_server.py --with-plans       # Include plans from data/plans/
    python scripts/build_server.py --zip              # Also create a .zip archive
"""

import sys
import shutil
import argparse
from pathlib import Path
from datetime import datetime

# Calculate paths
SCRIPT_DIR = Path(__file__).resolve().parent
SERVER_DIR = SCRIPT_DIR.parent
PROJECT_ROOT = SERVER_DIR.parent.parent  # normCode root

# Directories to copy from server
SERVER_COMPONENTS = [
    "server.py",
    "launch.py",
    "requirements.txt",
    "routes",
    "service",
    "tools",
    "static",
    "mock_users",
    "resources",
    "scripts",
]

# Directories from infra/ that are needed (the whole infra folder)
INFRA_COMPONENTS = [
    "infra",
]

# Files/dirs to exclude
EXCLUDE_PATTERNS = [
    "__pycache__",
    "*.pyc",
    ".git",
    ".DS_Store",
    "*.log",
]


def should_exclude(path: Path) -> bool:
    """Check if a path should be excluded."""
    name = path.name
    for pattern in EXCLUDE_PATTERNS:
        if pattern.startswith("*"):
            if name.endswith(pattern[1:]):
                return True
        elif name == pattern:
            return True
    return False


def copy_tree_filtered(src: Path, dst: Path, verbose: bool = False):
    """Copy directory tree, excluding unwanted files."""
    if not src.exists():
        return 0
    
    copied = 0
    dst.mkdir(parents=True, exist_ok=True)
    
    for item in src.iterdir():
        if should_exclude(item):
            continue
        
        dst_item = dst / item.name
        
        if item.is_dir():
            copied += copy_tree_filtered(item, dst_item, verbose)
        else:
            shutil.copy2(item, dst_item)
            if verbose:
                print(f"  + {dst_item.relative_to(dst.parent.parent)}")
            copied += 1
    
    return copied


def build_server_package(
    output_dir: Path,
    include_plans: bool = False,
    include_config: bool = False,
    create_zip: bool = False,
    verbose: bool = True
) -> Path:
    """
    Build a standalone server package.
    
    Args:
        output_dir: Where to create the package
        include_plans: Include plans from data/plans/
        include_config: Include config from data/config/
        create_zip: Also create a .zip archive
        verbose: Print progress
    
    Returns:
        Path to created package
    """
    package_name = f"normcode-server"
    package_dir = output_dir / package_name
    
    # Clean existing
    if package_dir.exists():
        if verbose:
            print(f"Removing existing: {package_dir}")
        shutil.rmtree(package_dir)
    
    package_dir.mkdir(parents=True)
    
    if verbose:
        print(f"\n{'='*60}")
        print(f"Building NormCode Server Package")
        print(f"{'='*60}")
        print(f"Source: {SERVER_DIR}")
        print(f"Output: {package_dir}")
        print(f"{'='*60}\n")
    
    total_files = 0
    
    # 1. Copy server components
    if verbose:
        print("[1/4] Copying server components...")
    
    for component in SERVER_COMPONENTS:
        src = SERVER_DIR / component
        if not src.exists():
            if verbose:
                print(f"  - Skipping (not found): {component}")
            continue
        
        dst = package_dir / component
        
        if src.is_file():
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
            total_files += 1
            if verbose:
                print(f"  + {component}")
        else:
            copied = copy_tree_filtered(src, dst, verbose=False)
            total_files += copied
            if verbose:
                print(f"  + {component}/ ({copied} files)")
    
    # 2. Copy infra components
    if verbose:
        print("\n[2/4] Copying infra (NormCode runtime)...")
    
    for infra_path in INFRA_COMPONENTS:
        src = PROJECT_ROOT / infra_path
        if not src.exists():
            if verbose:
                print(f"  - Skipping (not found): {infra_path}")
            continue
        
        # Preserve directory structure
        dst = package_dir / infra_path
        copied = copy_tree_filtered(src, dst, verbose=False)
        total_files += copied
        if verbose:
            print(f"  + {infra_path}/ ({copied} files)")
    
    # 3. Create data directories
    if verbose:
        print("\n[3/4] Setting up data directories...")
    
    data_dir = package_dir / "data"
    (data_dir / "plans").mkdir(parents=True, exist_ok=True)
    (data_dir / "runs").mkdir(parents=True, exist_ok=True)
    (data_dir / "config").mkdir(parents=True, exist_ok=True)
    
    if verbose:
        print(f"  + data/plans/")
        print(f"  + data/runs/")
        print(f"  + data/config/")
    
    # Include plans if requested
    if include_plans:
        src_plans = SERVER_DIR / "data" / "plans"
        if src_plans.exists():
            copied = copy_tree_filtered(src_plans, data_dir / "plans", verbose=False)
            total_files += copied
            if verbose:
                print(f"  + Included {copied} plan files")
    
    # Include config if requested
    if include_config:
        src_config = SERVER_DIR / "data" / "config"
        if src_config.exists():
            copied = copy_tree_filtered(src_config, data_dir / "config", verbose=False)
            total_files += copied
            if verbose:
                print(f"  + Included {copied} config files")
    
    # 4. Create helper files
    if verbose:
        print("\n[4/4] Creating helper files...")
    
    # Create settings template
    settings_template = """# NormCode LLM Settings
# Configure your LLM providers here

# Default base URL (for Alibaba DashScope)
BASE_URL: https://dashscope.aliyuncs.com/compatible-mode/v1

# Alibaba Qwen
qwen-plus:
  model: qwen-plus
  api_key: your-dashscope-api-key-here

qwen-turbo-latest:
  model: qwen-turbo-latest
  api_key: your-dashscope-api-key-here

# OpenAI GPT
gpt-4o:
  model: gpt-4o
  api_key: your-openai-key-here
  base_url: https://api.openai.com/v1

# Anthropic Claude
claude-3-sonnet:
  model: claude-3-sonnet-20240229
  api_key: your-anthropic-key-here
  base_url: https://api.anthropic.com/v1

# Demo mode (mock responses, no API needed)
demo:
  model: demo
  is_mock: true
"""
    
    settings_file = data_dir / "config" / "settings.yaml.template"
    settings_file.write_text(settings_template, encoding='utf-8')
    total_files += 1
    if verbose:
        print(f"  + data/config/settings.yaml.template")
    
    # Create startup script for Linux
    startup_sh = """#!/bin/bash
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
"""
    
    startup_file = package_dir / "start.sh"
    startup_file.write_text(startup_sh, encoding='utf-8')
    total_files += 1
    if verbose:
        print(f"  + start.sh")
    
    # Create startup script for Windows
    startup_bat = """@echo off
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
if not exist "data\\config\\settings.yaml" (
    copy "data\\config\\settings.yaml.template" "data\\config\\settings.yaml"
    echo Created settings.yaml from template
    echo Edit data\\config\\settings.yaml to add your API keys
)

REM Start server
echo Starting NormCode Server...
python launch.py --quick %*
"""
    
    startup_bat_file = package_dir / "start.bat"
    startup_bat_file.write_text(startup_bat, encoding='utf-8')
    total_files += 1
    if verbose:
        print(f"  + start.bat")
    
    # Create README
    readme = f"""# NormCode Deployment Server

Standalone server package for executing NormCode plans.

Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}

## Quick Start

### Linux/macOS
```bash
chmod +x start.sh
./start.sh
```

### Windows
```cmd
start.bat
```

### Manual Start
```bash
pip install -r requirements.txt
python launch.py --quick
```

## Configuration

1. Copy the settings template:
   ```bash
   cp data/config/settings.yaml.template data/config/settings.yaml
   ```

2. Edit `data/config/settings.yaml` and add your LLM API keys.

3. Start the server.

## Accessing the Server

- **Dashboard**: http://localhost:8080/server/ui
- **API Docs**: http://localhost:8080/docs
- **API Base**: http://localhost:8080

## Deploying Plans

1. Via Web UI: Open dashboard → Deploy → Upload zip
2. Via API: POST /plans/deploy with zip file
3. Via directory: Copy plan folder to data/plans/

## Directory Structure

```
normcode-server/
├── launch.py           # Interactive launcher
├── server.py           # FastAPI server
├── start.sh            # Linux startup script
├── start.bat           # Windows startup script
├── requirements.txt    # Python dependencies
├── infra/              # NormCode runtime
├── routes/             # API endpoints
├── service/            # Business logic
├── static/             # Web dashboard
├── tools/              # Deployment tools
└── data/
    ├── config/         # Server settings
    │   └── settings.yaml
    ├── plans/          # Deployed plans
    └── runs/           # Execution data
```

## Running as a Service (Linux)

Create `/etc/systemd/system/normcode.service`:

```ini
[Unit]
Description=NormCode Deployment Server
After=network.target

[Service]
Type=simple
User=your-user
WorkingDirectory=/path/to/normcode-server
ExecStart=/usr/bin/python3 launch.py --quick --port 8080
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
```

Then:
```bash
sudo systemctl daemon-reload
sudo systemctl enable normcode
sudo systemctl start normcode
```
"""
    
    readme_file = package_dir / "README.md"
    readme_file.write_text(readme, encoding='utf-8')
    total_files += 1
    if verbose:
        print(f"  + README.md")
    
    # Summary
    if verbose:
        print(f"\n{'='*60}")
        print(f"Package created: {package_dir}")
        print(f"Total files: {total_files}")
        
        # Calculate size
        total_size = sum(f.stat().st_size for f in package_dir.rglob('*') if f.is_file())
        if total_size > 1024 * 1024:
            size_str = f"{total_size / (1024*1024):.1f} MB"
        else:
            size_str = f"{total_size / 1024:.1f} KB"
        print(f"Total size: {size_str}")
        print(f"{'='*60}\n")
    
    # Create zip if requested
    if create_zip:
        zip_path = output_dir / f"{package_name}.zip"
        if verbose:
            print(f"Creating zip archive: {zip_path}")
        shutil.make_archive(str(output_dir / package_name), 'zip', output_dir, package_name)
        if verbose:
            zip_size = zip_path.stat().st_size
            if zip_size > 1024 * 1024:
                zip_size_str = f"{zip_size / (1024*1024):.1f} MB"
            else:
                zip_size_str = f"{zip_size / 1024:.1f} KB"
            print(f"Zip created: {zip_path} ({zip_size_str})")
    
    return package_dir


def main():
    parser = argparse.ArgumentParser(
        description="Build NormCode Server deployment package",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python scripts/build_server.py                    # Build to ./dist/
  python scripts/build_server.py -o ~/deploy        # Custom output
  python scripts/build_server.py --with-plans       # Include deployed plans
  python scripts/build_server.py --zip              # Also create .zip
  python scripts/build_server.py --zip -o .         # Create zip in current dir
        """
    )
    
    parser.add_argument(
        '-o', '--output',
        type=Path,
        default=SERVER_DIR / "dist",
        help='Output directory (default: ./dist/)'
    )
    parser.add_argument(
        '--with-plans',
        action='store_true',
        help='Include plans from data/plans/'
    )
    parser.add_argument(
        '--with-config',
        action='store_true',
        help='Include config from data/config/ (including API keys!)'
    )
    parser.add_argument(
        '--zip',
        action='store_true',
        help='Also create a .zip archive'
    )
    parser.add_argument(
        '-q', '--quiet',
        action='store_true',
        help='Suppress output'
    )
    
    args = parser.parse_args()
    
    try:
        result = build_server_package(
            output_dir=args.output.resolve(),
            include_plans=args.with_plans,
            include_config=args.with_config,
            create_zip=args.zip,
            verbose=not args.quiet
        )
        
        if not args.quiet:
            print(f"\nTo deploy on CVM:")
            print(f"  1. Copy {result.name}/ to your CVM")
            print(f"  2. Run: ./start.sh (Linux) or start.bat (Windows)")
            print(f"  3. Open: http://your-cvm-ip:8080/server/ui")
            
    except Exception as e:
        print(f"Error: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)


if __name__ == "__main__":
    main()

