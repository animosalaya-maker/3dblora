# Backup helper (see server.mjs). Deployed as its own small Coolify app next to the main app.
FROM node:22-alpine
RUN apk add --no-cache postgresql17-client
WORKDIR /app
COPY backup-pull/server.mjs ./
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
