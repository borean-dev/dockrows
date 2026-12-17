FROM oven/bun:1.3.13-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src

LABEL org.opencontainers.image.source="https://github.com/borean-dev/dockrows"
LABEL org.opencontainers.image.licenses="MIT"
LABEL io.modelcontextprotocol.server.name="io.github.borean-dev/dockrows"

ENTRYPOINT ["bun", "run", "/app/src/cli.ts", "mcp"]
