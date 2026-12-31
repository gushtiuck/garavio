# Garavio Manager

Aplicação web self-hosted para gestão de oficinas automóveis. Esta versão inclui as fundações, os dados principais, as marcações, os orçamentos, as folhas de obra e as estimativas inteligentes de tempo e preço.

## Requisitos

- Node.js 22
- Docker e Docker Compose
- PostgreSQL 16, fornecido pelo Compose

## Arranque local

1. Copie `.env.example` para `.env` e preencha os valores.
2. Arranque a base de dados:

```bash
docker compose up -d db
```

3. Instale dependências, aplique migrations e crie o administrador inicial:

```bash
npm install
npx prisma migrate dev --name init
npx prisma db seed
```

4. Arranque a aplicação:

```bash
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000) e entre com `SEED_ADMIN_EMAIL` e `SEED_ADMIN_PASSWORD`.

## Docker

```bash
docker compose up --build
docker compose exec app npx prisma db seed
```

A aplicação fica em `http://localhost:3000`. O seed só deve ser executado na primeira instalação ou quando for preciso recriar o administrador.

## Isolamento

A identidade, os papéis e o registo de oficinas vivem no schema `public`. Cada oficina recebe um schema PostgreSQL próprio, com o nome `ws_` seguido do UUID sem hífenes. Clientes, veículos, mecânicos, catálogo, disponibilidade, marcações, planeamento, orçamentos, folhas de obra e estimativas ficam nesse schema. A partir da Fase 3 uma instalação pode ter várias oficinas, limitadas por `MAX_WORKSHOPS`.

## Backups

Cópia da base de dados:

```bash
docker compose exec db pg_dump -U garavio garavio > backup-garavio.sql
```

Restauro:

```bash
docker compose exec -T db psql -U garavio garavio < backup-garavio.sql
```

Guarde também o volume `garavio_files`. As fotografias da receção ficam nesse volume, fora da pasta pública, e só são servidas depois de autenticação. Em desenvolvimento local os ficheiros ficam em `FILES_DIR`, por omissão `./storage`.

## Testes

```bash
npm test
```

## Fases seguintes

As estimativas usam a mediana de folhas concluídas e nunca atualizam o catálogo automaticamente. O operador pode sempre ajustar o tempo e o preço sugeridos. A confirmação digital da receção também fica para mais tarde. O envio por email ou WhatsApp ainda não está implementado: marcar como enviado só altera o estado. A identificação por fotografia e as consultas externas de matrícula ou VIN também ficam para fases posteriores. O calendário e o ecrã `/tv` atualizam por WebSocket, com atualização periódica se a ligação falhar.
