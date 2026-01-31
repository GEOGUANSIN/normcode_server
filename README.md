# NormCode Deployment Server

Standalone server package for executing NormCode plans.

Generated: 2026-01-31 11:05:00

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
