FROM node:22-bookworm-slim AS base
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# A chave das Server Actions passa de um build para o seguinte. Sem isto, os botões
# dos separadores abertos antes de uma atualização deixavam de funcionar.
RUN --mount=type=cache,id=garavio-next-key,target=/next-key \
  mkdir -p .next/cache \
  && if [ -f /next-key/.rscinfo ]; then cp /next-key/.rscinfo .next/cache/; fi \
  && npx prisma generate \
  && npm run build \
  && cp .next/cache/.rscinfo /next-key/

FROM base AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=builder /app /app
EXPOSE 3000
CMD ["sh", "-c", "npx prisma migrate deploy && npm start"]
