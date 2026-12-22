# Build: docker build --build-context contracts=../platform-ops/contracts -t agent-console .
FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS build
WORKDIR /src/agent-console
COPY --from=contracts typescript /src/platform-ops/contracts/typescript
COPY --from=contracts platform_contracts/transitions.json /src/platform-ops/contracts/platform_contracts/
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /src/agent-console/package.json ./
COPY --from=build /src/agent-console/node_modules ./node_modules
COPY --from=build /src/agent-console/dist ./dist
COPY --from=build /src/agent-console/dist-server ./dist-server
USER node
EXPOSE 8480
CMD ["node", "dist-server/main.js"]
