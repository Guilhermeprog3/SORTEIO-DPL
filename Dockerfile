FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build && npm prune --omit=dev
ENV PORT=3001 DATA_DIR=/app/data
EXPOSE 3001
VOLUME ["/app/data"]
CMD ["node", "server/index.js"]
