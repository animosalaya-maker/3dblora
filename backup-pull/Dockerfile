# Backup helper (see server.mjs). Deployed as its own small Coolify app next to the main app.
# pg_dump 18 also dumps older servers (16, 17), so one image fits every database.
FROM postgres:18-alpine
RUN apk add --no-cache nodejs
WORKDIR /app
COPY backup-pull/server.mjs ./
USER postgres
EXPOSE 8080
CMD ["node", "server.mjs"]
