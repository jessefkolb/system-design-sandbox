FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY worker.js ./
EXPOSE 3002
CMD ["node", "worker.js"]
