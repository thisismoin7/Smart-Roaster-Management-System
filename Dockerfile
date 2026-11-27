# One container: builds the React app, then the Node API serves it and the /api routes.
FROM node:20-alpine AS web
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm install
COPY frontend ./
RUN npm run build

FROM node:20-alpine
WORKDIR /app
COPY backend ./backend
COPY --from=web /app/frontend/dist ./frontend/dist
ENV PORT=3001 DATA_FILE=/data/store.json
VOLUME /data
EXPOSE 3001
CMD ["node", "backend/src/server.js"]
