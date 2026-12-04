# Prospec API: Node 22, sem dependências npm, usuário 1000, sistema de arquivos só de leitura (no compose).
FROM node:22-alpine
WORKDIR /app
COPY package.json server.js ./
ENV NODE_ENV=production PORT=8083
USER 1000:1000
EXPOSE 8083
CMD ["node", "server.js"]
