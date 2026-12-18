# DockRows

**Turn packing slip and delivery note PDFs into editable receiving rows — deterministic local extraction with zero external LLM calls.**

- Instant browser extractor & editable review grid: **https://dockrows.borean.dev**
- Zero runtime dependencies. Formula-injection-safe CSV, Excel-ready exports, JSON output, CLI, and MCP stdio server.

## Quick Start

### Run with Bun
```bash
bunx github:borean-dev/dockrows extract packing-slip.pdf --format csv
bunx github:borean-dev/dockrows extract packing-slip.pdf --format json
```

### Standalone Linux x64 Binary
Download `dockrows-linux-x64` from [Releases](https://github.com/borean-dev/dockrows/releases/latest).

### MCP Server (Claude / Cursor / Warehouse Agents)
```json
{
  "mcpServers": {
    "dockrows": {
      "command": "bunx",
      "args": ["github:borean-dev/dockrows", "mcp"]
    }
  }
}
```


### MCP Server via Official OCI Image (Docker / GHCR)
```json
{
  "mcpServers": {
    "dockrows": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "ghcr.io/borean-dev/dockrows:1.0.0"]
    }
  }
}
```

## Hosted Warehouse Workspaces & API
Need saved supplier templates and high-volume receiving API quotas (200 to 2,500+ pages/month)? Visit **https://dockrows.borean.dev** (`support@borean.dev`).

### Glama MCP Directory

[![DockRows MCP server](https://glama.ai/mcp/servers/borean-dev/dockrows/badges/score.svg)](https://glama.ai/mcp/servers/borean-dev/dockrows)

View [DockRows on Glama](https://glama.ai/mcp/servers/borean-dev/dockrows) to browse available tools, check its quality score, or test the server online with [MCP Inspector](https://glama.ai/mcp/inspector).

## License
MIT — Copyright (c) 2026 [Borea](https://borean.dev).
