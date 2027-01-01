# Garavio Manager

Aplicação web self-hosted para gestão de oficinas automóveis. Esta versão inclui as fundações, os dados principais, as marcações, os orçamentos, as folhas de obra, as estimativas inteligentes de tempo e preço, a identificação de veículos por fotografia, as comunicações com clientes, a preparação de faturação externa e o painel de otimização.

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

As permissões de cada papel estão em `src/lib/permissions.ts` e têm efeito assim que a aplicação é atualizada. Um mecânico só vê a página «O meu trabalho», com os veículos que lhe estão atribuídos para o dia e todos os que tem na oficina com folha de obra aberta. Pode ainda pegar numa viatura que já esteja na oficina sem mecânico atribuído, e o que acaba passa para o separador «Histórico». Para isso a conta tem de estar ligada à ficha de mecânico, em Utilizadores. Os schemas das oficinas são atualizados automaticamente quando a aplicação os usa.

## Docker

```bash
docker compose up --build
docker compose exec app npx prisma db seed
```

A aplicação fica em `http://localhost:3000`. O seed só deve ser executado na primeira instalação ou quando for preciso recriar o administrador.

## Isolamento

A identidade, os papéis e o registo de oficinas vivem no schema `public`. Cada oficina recebe um schema PostgreSQL próprio, com o nome `ws_` seguido do UUID sem hífenes. Clientes, veículos, mecânicos, catálogo, disponibilidade, marcações, planeamento, orçamentos, folhas de obra, estimativas, identificações, comunicações e faturação ficam nesse schema. A partir da Fase 3 uma instalação pode ter várias oficinas, limitadas por `MAX_WORKSHOPS`.

## Identificação de veículos

Em Veículos, o botão «Criar por fotografia» lê a matrícula com OCR local (`tesseract.js`) e abre a ficha já preenchida, ou mostra a ficha existente se a matrícula já estiver na oficina. A aplicação procura primeiro as zonas com ar de matrícula, endireita-as e só depois as lê. O resultado fica em cache durante 24 horas. A consulta externa de dados técnicos só existirá quando houver fornecedor contratado; até lá a aplicação indica claramente que essa consulta está indisponível.

Regras desta fase:

- o OCR e qualquer leitura visual são provisórios;
- a análise visual local pode sugerir a cor aparente; a marca só é sugerida se o texto da imagem a mostrar;
- marca, modelo, motorização, versão e ano não são dados como certos a partir da fotografia;
- o operador confirma sempre antes de criar ou reutilizar uma ficha;
- não são preenchidos dados inventados;
- as fotografias ficam em `FILES_DIR`, fora da pasta pública, e só são servidas depois de autenticação;
- as fotografias de identificações não confirmadas são eliminadas ao fim do prazo definido nas definições da oficina, por omissão 90 dias.

Se o OCR local falhar, o fluxo continua com leitura assistida: o operador vê a fotografia, introduz ou corrige a matrícula e confirma.

## Captura inteligente

O botão «Captura inteligente», na Receção, Veículos, Clientes e Folhas, aceita fotografia, imagem ou PDF (até 8 MB e 10 páginas), por câmara, ficheiro, arrastar ou colar. Reconhece matrícula, VIN, DUA/livrete e folha de obra, e prepara cliente, veículo e folha num só ecrã.

- Só se pede confirmação do que foi lido com pouca certeza, é inválido ou aponta para mais do que uma ficha.
- Antes de criar, procura o veículo por matrícula e VIN e o cliente por NIF, email e telefone.
- Cliente, veículo e folha são gravados numa única transação: ou fica tudo, ou não fica nada. Dois cliques não criam duas folhas.
- O original fica anexado ao veículo e à folha, e a importação fica no registo de auditoria. Capturas por confirmar são eliminadas no mesmo prazo das fotografias de identificação.
- Se a leitura falhar, o original fica guardado e os formulários normais abrem com o que foi possível ler.

**Quem lê os documentos.** Há três hipóteses, por esta ordem:

1. **Google Gemini**, se `GEMINI_API_KEY` estiver definida no servidor e a oficina a tiver ativado em Definições > Integrações > IA / Gemini. Aí escolhem-se também o modelo, o tempo limite e o limite de pedidos por dia, e testa-se a ligação. A chave nunca é mostrada nem guardada na base de dados.
2. **Anthropic**, se `ANTHROPIC_API_KEY` estiver definida. `CAPTURE_AI_MODEL` muda o modelo.
3. **Leitura local** (Tesseract e texto do PDF), sem nada sair do servidor. Serve para texto impresso, não para manuscrito.

Um documento nunca é enviado aos dois fornecedores. Se a IA falhar (rede, tempo esgotado, quota `429` ou erro `5xx`), há até três tentativas curtas, na Gemini mudando para um modelo mais rápido; depois a leitura passa a local, o rascunho abre para revisão e o motivo fica na auditoria (`capture.ai_failed`). O mesmo ficheiro lido por IA não volta a ser pago durante 24 horas na mesma oficina. `CAPTURE_DAILY_LIMIT` é o máximo de capturas por oficina em 24 horas.

**Privacidade e RGPD.** Com IA ativa, a fotografia ou o PDF, que pode ter nome, NIF e morada, é enviado para a Google ou para a Anthropic. As fotografias seguem reduzidas e sem metadados (localização, telemóvel); os PDF seguem como estão. Antes de ativar, informe os clientes, aceite o acordo de tratamento de dados do fornecedor e inclua-o no registo de tratamentos.

- Google: use um projeto com faturação ativa. Nos serviços gratuitos os dados podem servir para melhorar produtos da Google e ser vistos por pessoas; os [termos](https://aistudio.google.com/docs/terms) pedem que não se enviem dados pessoais e, no Espaço Económico Europeu, exigem os serviços pagos para aplicações com utilizadores. Mesmo nos pagos, os pedidos ficam registados durante um período limitado para deteção de abusos.
- Anthropic: o modelo por omissão, `claude-opus-5-6`, exige retenção dos dados durante 30 dias.

## Comunicações

A Fase 8 gere templates, histórico, fila, novas tentativas e idempotência. Os eventos operacionais usam as preferências e o consentimento do cliente.

- o email é enviado por SMTP quando o servidor e o remetente estão gravados em Integrações, ou, em alternativa, quando `SMTP_HOST` e `SMTP_FROM` estão definidos;
- SMS, WhatsApp e Telegram estão preparados na arquitetura, mas não enviam enquanto não houver fornecedor contratado;
- sem consentimento ou sem canal preferido, a comunicação fica registada como ignorada;
- o mesmo evento não é enviado duas vezes para o mesmo canal e entidade.

Os templates aceitam `{cliente}`, `{matricula}`, `{oficina}`, `{data}`, `{periodo}`, `{orcamento}`, `{folha}` e `{estado}`.

## Faturação e integrações

A Fase 9 liga o Garavio a um software externo de faturação. A aplicação não emite documentos fiscais.

- a faturação só parte de uma folha de obra concluída e validada;
- o Garavio envia os dados da folha ao software externo e guarda o identificador, o número e o PDF devolvidos;
- o pedido guarda o payload, o estado, o identificador externo, a resposta e os erros;
- a mesma folha não gera um segundo pedido;
- uma fatura só fica emitida depois de confirmação externa;
- sem software e credenciais em Integrações, o pedido fica registado como indisponível.

A API REST está documentada em `/api/v1` e autentica com `Authorization: Bearer <chave>`. As chaves são criadas em Definições, no separador API, e ficam limitadas à oficina. As interligações configuram-se em Definições, no separador Integrações, com subseparadores para SMTP, webhooks, faturação, WhatsApp e os restantes canais.

Os webhooks entram em `/api/webhooks/faturacao` com os cabeçalhos `X-Garavio-Workshop` e `X-Garavio-Signature`. A assinatura é o HMAC SHA-256 do corpo, em hexadecimal, com o segredo gravado em Integrações ou, em alternativa, com `BILLING_WEBHOOK_SECRET`. Sem esse segredo, os webhooks ficam inativos. Um `event_id` repetido não é processado outra vez.

## Otimização

A Fase 10 acrescenta o painel operacional, a produtividade e o planeamento inteligente.

- o painel filtra por dia, semana, mês, mecânico e serviço;
- os indicadores usam marcações, receções, folhas, orçamentos e capacidade reais;
- a produtividade compara o tempo aprovado com o tempo real;
- o planeamento identifica sobrecarga, capacidade livre, atrasos e conflitos de disponibilidade;
- as sugestões só alteram o planeamento interno depois de aprovação do operador;
- as marcações dos clientes não são alteradas automaticamente;
- as estimativas passam a sugerir a mediana sem valores atípicos quando restam pelo menos 4 amostras.

## Backups

Cópia da base de dados:

```bash
docker compose exec db pg_dump -U garavio garavio > backup-garavio.sql
```

Restauro:

```bash
docker compose exec -T db psql -U garavio garavio < backup-garavio.sql
```

Guarde também o volume `garavio_files`. As fotografias da receção e da identificação ficam nesse volume, fora da pasta pública, e só são servidas depois de autenticação. O logotipo da empresa (Definições → Oficina) também fica nesse volume, mas é público, porque aparece na página de entrada. Sai também no cabeçalho do PDF da folha de obra. Em desenvolvimento local os ficheiros ficam em `FILES_DIR`, por omissão `./storage`.

## Testes

```bash
npm test
```

## Definições, capacidade e comunicações

As ligações externas, dispositivos TV, chaves da API e testes de SMTP/webhook estão em Integrações e Definições. Os segredos ficam no servidor e não voltam a aparecer em claro. A capacidade usa dias de serviço, pausas, mecânicos, elevadores, baias e eficiência; marcações e planeamento bloqueiam períodos em sobrecarga. As comunicações entram em fila automaticamente (`queued`, `retrying`, `sent`, `failed`, `blocked`) e o reenvio manual só aparece depois de falha ou bloqueio.

## Limitações atuais

A receção (`/rececao`) tem uma só pesquisa: matrícula, cliente, telefone ou número da folha. Escolher uma folha ou uma marcação de hoje preenche o cliente, a viatura, o mecânico e as notas. O cliente e a viatura novos criam-se no mesmo ecrã, à mão ou a partir de uma fotografia, e ficam gravados com a folha numa única transação. O mecânico sugerido é o que fica livre mais cedo, contando o horário, as ausências, o planeamento e as folhas que já tem; pode sempre escolher-se outro.

A ficha da viatura abre com o acompanhamento da visita: marcação, chegada, reparação, pronta e entregue. Dali dá-se entrada, contam-se os tempos dos serviços, acrescentam-se notas, conclui-se a folha e regista-se a entrega. A marcação acompanha sempre a folha de obra, sem andar para trás, e cada aviso ao cliente sai uma só vez.

A ficha do mecânico tem um separador com as reparações que lhe estão atribuídas, com os mesmos passos. A receção e a gestão podem ali dar entrada, contar ou registar tempo, acrescentar peças e notas, concluir e entregar, em nome do mecânico.

A ficha do cliente junta, em separadores, os dados, as viaturas, as folhas de obra com os documentos prontos a imprimir, as notas das reparações, os documentos digitalizados e as comunicações.

As estimativas usam a mediana de folhas concluídas e nunca atualizam o catálogo automaticamente. O operador pode sempre ajustar o tempo e o preço sugeridos. A confirmação digital da receção também fica para mais tarde. O email depende da configuração SMTP em Integrações. SMS, WhatsApp e Telegram ficam preparados até existir fornecedor contratado. A consulta externa de matrícula ou VIN fica inativa até existir fornecedor aprovado. A faturação externa também fica indisponível até existir software e credenciais em Integrações. O calendário e o ecrã `/tv` atualizam por WebSocket, com atualização periódica se a ligação falhar. O `/tv` mostra as viaturas por estado: à espera, em reparação, paradas e prontas para entrega. Uma viatura na oficina aparece sempre, seja qual for o dia da marcação; as marcações a que ninguém apareceu saem ao fim de sete dias. A barra compara o tempo contado com o previsto. As colunas que não cabem no ecrã rodam sozinhas.
