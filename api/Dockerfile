FROM node:22-slim
WORKDIR /app
COPY api/package.json api/package-lock.json ./
RUN npm ci --omit=dev
COPY api/src ./src
COPY api/scripts ./scripts
COPY agent ./agent
ENV NODE_ENV=production AGENT_DIR=/app/agent PORT=3001
USER node
EXPOSE 3001
CMD ["node", "src/index.js"]
