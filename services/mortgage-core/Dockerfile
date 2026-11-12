FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json ./apps/web/
COPY apps/api-gateway/package.json ./apps/api-gateway/
COPY services/mortgage-core/package.json ./services/mortgage-core/
COPY services/realty-core/package.json ./services/realty-core/
COPY services/integrations/package.json ./services/integrations/
COPY packages/contracts/package.json ./packages/contracts/
RUN npm ci --workspace @maestro/mortgage-core --workspace @maestro/contracts --include-workspace-root=false
COPY packages/contracts ./packages/contracts
COPY services/mortgage-core ./services/mortgage-core
RUN npm run build --workspace @maestro/contracts && npm run build --workspace @maestro/mortgage-core

FROM build AS test
CMD ["npm", "run", "test", "--workspace", "@maestro/mortgage-core"]

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json ./apps/web/
COPY apps/api-gateway/package.json ./apps/api-gateway/
COPY services/mortgage-core/package.json ./services/mortgage-core/
COPY services/realty-core/package.json ./services/realty-core/
COPY services/integrations/package.json ./services/integrations/
COPY packages/contracts/package.json ./packages/contracts/
RUN npm ci --omit=dev --workspace @maestro/mortgage-core --workspace @maestro/contracts --include-workspace-root=false && npm cache clean --force
COPY --from=build /app/packages/contracts/dist ./packages/contracts/dist
COPY --from=build /app/services/mortgage-core/dist ./services/mortgage-core/dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=6 CMD node -e "fetch('http://127.0.0.1:3000/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node", "services/mortgage-core/dist/main.js"]
