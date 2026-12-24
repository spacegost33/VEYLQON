FROM node:24-bookworm-slim
WORKDIR /srv/nova
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-fund --no-audit && npm cache clean --force
COPY --chown=node:node server ./server
COPY --chown=node:node cloudflare/origins.js ./cloudflare/origins.js
COPY --chown=node:node web ./web
COPY --chown=node:node apps/health-mobile/src ./apps/health-mobile/src
COPY --chown=node:node apps/air-mobile/src/agent-tools.mjs ./apps/air-mobile/src/agent-tools.mjs
COPY --chown=node:node apps/air-mobile/src/air-code-workspace.mjs ./apps/air-mobile/src/air-code-workspace.mjs
COPY --chown=node:node apps/air-mobile/src/air-plan-schema.mjs ./apps/air-mobile/src/air-plan-schema.mjs
COPY --chown=node:node apps/air-mobile/src/phone-controls.mjs ./apps/air-mobile/src/phone-controls.mjs
USER node
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
HEALTHCHECK --interval=20s --timeout=6s --start-period=40s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:'+process.env.PORT+'/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","server/index.js"]
