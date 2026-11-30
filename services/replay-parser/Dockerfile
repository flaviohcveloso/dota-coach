FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends bzip2 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY server.mjs .
ENV PORT=5700 CACHE_DIR=/data
VOLUME /data
EXPOSE 5700
CMD ["node", "server.mjs"]
