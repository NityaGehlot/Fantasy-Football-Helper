# Backup free host (Hugging Face Spaces, Docker). See docs/hosting.md.
# No AI on the server: the hosted site uses the AI on each user's own computer.
FROM node:20-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev
ENV LLM_PROVIDER=none PORT=7860
EXPOSE 7860
CMD ["npm", "start"]
