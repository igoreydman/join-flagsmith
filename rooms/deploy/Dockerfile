FROM node:22-alpine
WORKDIR /app
COPY package.json README.md LICENSE ./
COPY rooms ./rooms
COPY scripts/stock.mjs ./scripts/stock.mjs
COPY examples/stock-flagsmith/compose.yaml ./examples/stock-flagsmith/compose.yaml
COPY src/web/fonts ./src/web/fonts
RUN mkdir /data && chown node:node /data
USER node
ENV JOIN_DATA_DIR=/data JOIN_HOST=0.0.0.0 PORT=4331
EXPOSE 4331
VOLUME /data
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:4331/api/status',{headers:{host:new URL(process.env.JOIN_PUBLIC_URL||'http://localhost:4331').host}}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","rooms/server.mjs"]
