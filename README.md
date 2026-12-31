# Garavio Manager

Aplicação web self-hosted para gestão de oficinas automóveis. Esta versão inclui as fundações, os dados principais, as marcações, os orçamentos, as folhas de obra, as estimativas inteligentes de tempo e preço, a identificação de veículos por fotografia e as comunicações com clientes.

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

Depois de atualizar permissões, volte a executar `npx prisma db seed` para gravar os novos códigos no schema `public`. Os schemas das oficinas são atualizados automaticamente quando a aplicação os usa.

## Docker

```bash
docker compose up --build
docker compose exec app npx prisma db seed
```

A aplicação fica em `http://localhost:3000`. O seed só deve ser executado na primeira instalação ou quando for preciso recriar o administrador.

## Isolamento

A identidade, os papéis e o registo de oficinas vivem no schema `public`. Cada oficina recebe um schema PostgreSQL próprio, com o nome `ws_` seguido do UUID sem hífenes. Clientes, veículos, mecânicos, catálogo, disponibilidade, marcações, planeamento, orçamentos, folhas de obra, estimativas e identificações ficam nesse schema. A partir da Fase 3 uma instalação pode ter várias oficinas, limitadas por `MAX_WORKSHOPS`.

## Identificação de veículos

A Fase 7 permite capturar ou carregar uma fotografia, ler a matrícula com OCR local (`tesseract.js`), obter sugestões visuais provisórias e pesquisar a base interna por matrícula ou VIN. O resultado fica em cache durante 24 horas. A consulta externa de dados técnicos só existirá quando houver fornecedor contratado; até lá a aplicação indica claramente que essa consulta está indisponível.

Regras desta fase:

- o OCR e qualquer leitura visual são provisórios;
- a análise visual local pode sugerir a cor aparente; a marca só é sugerida se o texto da imagem a mostrar;
- marca, modelo, motorização, versão e ano não são dados como certos a partir da fotografia;
- o operador confirma sempre antes de criar ou reutilizar uma ficha;
- não são preenchidos dados inventados;
- as fotografias ficam em `FILES_DIR`, fora da pasta pública, e só são servidas depois de autenticação;
- as fotografias de identificações não confirmadas são eliminadas ao fim do prazo definido nas definições da oficina, por omissão 90 dias.

Se o OCR local falhar, o fluxo continua com leitura assistida: o operador vê a fotografia, introduz ou corrige a matrícula e confirma.

## Comunicações

A Fase 8 gere templates, histórico, fila, novas tentativas e idempotência. Os eventos operacionais usam as preferências e o consentimento do cliente.

- o email é enviado por SMTP quando `SMTP_HOST` e `SMTP_FROM` estão definidos;
- SMS, WhatsApp e Telegram estão preparados na arquitetura, mas não enviam enquanto não houver fornecedor contratado;
- sem consentimento ou sem canal preferido, a comunicação fica registada como ignorada;
- o mesmo evento não é enviado duas vezes para o mesmo canal e entidade.

Os templates aceitam `{cliente}`, `{matricula}`, `{oficina}`, `{data}`, `{periodo}`, `{orcamento}`, `{folha}` e `{estado}`.

## Backups

Cópia da base de dados:

```bash
docker compose exec db pg_dump -U garavio garavio > backup-garavio.sql
```

Restauro:

```bash
docker compose exec -T db psql -U garavio garavio < backup-garavio.sql
```

Guarde também o volume `garavio_files`. As fotografias da receção e da identificação ficam nesse volume, fora da pasta pública, e só são servidas depois de autenticação. Em desenvolvimento local os ficheiros ficam em `FILES_DIR`, por omissão `./storage`.

## Testes

```bash
npm test
```

## Fases seguintes

As estimativas usam a mediana de folhas concluídas e nunca atualizam o catálogo automaticamente. O operador pode sempre ajustar o tempo e o preço sugeridos. A confirmação digital da receção também fica para mais tarde. O email depende da configuração SMTP. SMS, WhatsApp e Telegram ficam preparados até existir fornecedor contratado. A consulta externa de matrícula ou VIN fica inativa até existir fornecedor aprovado. O calendário e o ecrã `/tv` atualizam por WebSocket, com atualização periódica se a ligação falhar.
