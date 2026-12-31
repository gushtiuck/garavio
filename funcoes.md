-Gestão de oficinas automóveis, mobile-first.
-Marcações divididas por dias, manhã e tarde.
-Planeamento da capacidade dos mecânicos.
-Calendário operacional para televisão.
-Clientes, veículos, orçamentos e folhas de obra.
-Identificação de veículos através de fotografia e IA.
-Consulta automática de informações técnicas pela matrícula ou VIN.
-Estimativas de duração baseadas no histórico real.
-Estimativas de preços baseadas nos últimos X trabalhos semelhantes.
-Comunicação por SMS, WhatsApp, Telegram e email.
-Preparação para integração com faturação externa.
-Arquitetura preparada para várias oficinas.
PROMPT



# PROJETO: GARAVIO MANAGER
# Sistema Inteligente de Gestão de Oficinas Automóveis
Quero desenvolver uma aplicação profissional de gestão de
oficinas automóveis chamada "GARAVIO MANAGER".
A aplicação deverá ser web, mobile-first, responsiva,
moderna, intuitiva, segura e escalável.
O objetivo é gerir todo o ciclo operacional de uma oficina:
- Clientes
- Veículos
- Marcações
- Planeamento de trabalhos
- Capacidade da oficina
- Orçamentos
- Folhas de obra
- Execução de reparações
- Tempos reais de trabalho
- Histórico de intervenções
- Estimativas inteligentes de duração
- Estimativas inteligentes de preços
- Identificação automática de veículos
- Consulta de dados técnicos automóveis
- Comunicação com clientes
- Calendário operacional para televisão
- Integração futura com faturação externa
- Indicadores de gestão e produtividade
IMPORTANTE:
Não quero apenas um protótipo visual.
Quero uma aplicação funcional, com persistência real,
base de dados relacional, autenticação, permissões,
validações, testes e arquitetura preparada para produção.
O desenvolvimento deverá ser incremental.
Não implementar todos os módulos simultaneamente.
Não inventar integrações externas nem apresentar
funcionalidades simuladas como se fossem reais.
========================================================
1. STACK TECNOLÓGICA
========================================================
Utilizar preferencialmente:
FRONTEND
- Next.js com App Router
- React
- TypeScript
- Tailwind CSS
- shadcn/ui
- Lucide Icons
- TanStack Query
- React Hook Form
- Zod
BACKEND
- Next.js Route Handlers
- TypeScript
- Serviços organizados por domínio
- Validação com Zod
- APIs REST documentadas
BASE DE DADOS
- PostgreSQL
- Prisma ORM
- Migrations versionadas
AUTENTICAÇÃO
- Auth.js
- Sessões seguras
- RBAC (Role-Based Access Control)
INFRAESTRUTURA
- Docker
- Docker Compose
- Variáveis de ambiente
- Preparação para instalação self-hosted
- Possibilidade de migração futura para cloud
TEMPO REAL
- Server-Sent Events ou WebSockets
- Escolher a solução mais adequada à arquitetura
TESTES
- Vitest
- React Testing Library
- Playwright
A escolha final das bibliotecas deve considerar
compatibilidade, manutenção e estabilidade.
Não utilizar dependências desnecessárias.
========================================================
2. PRINCÍPIOS GERAIS
========================================================
A aplicação deve ser:
- Mobile-first
- Responsiva
- Rápida
- Intuitiva
- Modular
- Segura
- Escalável
- Preparada para múltiplos utilizadores
- Preparada para múltiplas oficinas
A interface deverá estar em português de Portugal.
Idioma:
pt-PT
Datas:
DD/MM/YYYY
Horas:
Formato de 24 horas
Moeda:
EUR
Fuso horário:
Europe/Lisbon
Os horários devem ser guardados de forma
consistente na base de dados.
Utilizar UTC para instantes absolutos e
converter para o fuso horário da oficina
na apresentação.
Não assumir que todas as oficinas terão
os mesmos horários de funcionamento.
Os parâmetros operacionais devem ser configuráveis.
========================================================
3. ARQUITETURA MULTIOFICINA
========================================================
Preparar a aplicação para suportar várias oficinas.
Cada oficina deverá possuir:
- Identificação
- Nome
- NIF
- Morada
- Contactos
- Horário de funcionamento
- Configurações
- Utilizadores
- Mecânicos
- Clientes
- Veículos
- Marcações
- Orçamentos
- Folhas de obra
Os dados devem estar isolados por oficina.
Um utilizador poderá, futuramente,
ter acesso a várias oficinas.
O acesso deverá depender das permissões atribuídas.
Todas as operações de leitura e escrita devem
validar o contexto da oficina no backend.
Nunca confiar exclusivamente no identificador
de oficina enviado pelo frontend.
========================================================
4. UTILIZADORES E PERMISSÕES
========================================================
Criar os seguintes perfis iniciais:
ADMINISTRADOR
- Configuração global
- Gestão de utilizadores
- Gestão de oficinas
- Acesso completo
GESTOR
- Planeamento
- Clientes
- Veículos
- Orçamentos
- Folhas de obra
- Relatórios
- Configurações operacionais
RECECIONISTA
- Clientes
- Veículos
- Marcações
- Orçamentos
- Receção e entrega de veículos
MECÂNICO
- Consultar trabalhos atribuídos
- Iniciar trabalhos
- Pausar trabalhos
- Concluir trabalhos
- Registar tempos
- Registar observações
- Registar peças utilizadas
TV
- Visualização operacional
- Sem permissões de edição
Implementar permissões no backend.
Todas as ações críticas devem ser auditáveis.
========================================================
5. GESTÃO DE CLIENTES
========================================================
Criar um módulo de clientes.
Campos:
- ID
- Nome
- NIF
- Telefone
- Telemóvel
- Email
- Morada
- Código postal
- Localidade
- Observações
- Data de criação
- Data de atualização
Permitir:
- Criar
- Editar
- Consultar
- Pesquisar
- Consultar histórico
Pesquisar por:
- Nome
- NIF
- Telefone
- Email
- Matrícula
Cada cliente pode estar associado a vários veículos.
Guardar preferências de comunicação:
- SMS
- WhatsApp
- Telegram
- Email
Guardar consentimentos aplicáveis e respetivas datas.
Distinguir comunicações operacionais
de comunicações comerciais.
========================================================
6. GESTÃO DE VEÍCULOS
========================================================
Cada veículo deverá possuir:
- ID
- Matrícula
- VIN / número de chassis
- Marca
- Modelo
- Versão
- Motorização
- Código do motor
- Combustível
- Cilindrada
- Potência
- Ano
- Data da primeira matrícula
- Tipo de caixa
- Carroçaria
- Cor
- Quilometragem
- Observações
- Data de criação
- Data de atualização
Guardar:
- Histórico de proprietários
- Histórico de quilometragem
- Histórico de reparações
- Histórico de orçamentos
- Histórico de marcações
- Histórico de custos
- Fotografias
- Documentos associados
Um veículo poderá mudar de proprietário.
Não apagar o histórico anterior.
Evitar duplicação de veículos.
Utilizar matrícula e VIN como identificadores
de pesquisa, considerando que podem existir
alterações de matrícula.
========================================================
7. IDENTIFICAÇÃO DE VEÍCULOS POR FOTOGRAFIA
========================================================
Esta é uma funcionalidade importante.
Quero permitir criar uma ficha de veículo
através da câmara do smartphone.
FLUXO:
1. Operador seleciona "Novo veículo".
2. Seleciona "Identificar por fotografia".
3. Abre a câmara do smartphone.
4. Fotografa o veículo com matrícula visível.
5. A aplicação processa a fotografia.
6. Identifica a matrícula através de OCR.
7. Normaliza a matrícula.
8. Pesquisa o veículo na base de dados interna.
9. Se necessário, consulta um fornecedor externo.
10. Preenche os campos disponíveis.
11. Operador confirma ou corrige os dados.
12. Guarda a ficha do veículo.
A aplicação deverá permitir:
- Capturar fotografia
- Carregar fotografia existente
- Pré-visualizar imagem
- Repetir captura
- Corrigir matrícula manualmente
- Confirmar resultados
- Criar ficha manualmente
Criar uma arquitetura independente do
fornecedor de reconhecimento.
Interface:
VehicleRecognitionProvider
A IA poderá sugerir:
- Matrícula
- Marca provável
- Modelo provável
- Tipo de veículo
- Cor aparente
IMPORTANTE:
Não considerar reconhecimento visual como
confirmação técnica.
A fotografia não garante identificação exata
de motorização, versão ou ano.
Dados técnicos devem ser confirmados através
de fonte externa fiável ou pelo operador.
Guardar a origem de cada informação:
- OCR
- IA visual
- API externa
- Introdução manual
Guardar também um indicador de confiança
quando tecnicamente justificável.
Os dados incertos devem ser apresentados
como provisórios.
Não preencher silenciosamente campos
com informação inventada.
Implementar tratamento seguro das fotografias,
controlo de acesso e política de retenção.
========================================================
8. CONSULTA DE DADOS AUTOMÓVEIS
========================================================
Quero uma experiência semelhante à identificação
de veículos existente em plataformas como AUTODOC.
O operador introduz uma matrícula ou VIN
e a aplicação tenta obter informações técnicas.
Criar interface:
VehicleDataProvider
Operações previstas:
- lookupByPlate()
- lookupByVIN()
- getVehicleDetails()
- getCompatibleParts()
A arquitetura deverá permitir integrar
diferentes fornecedores.
Investigar opções como:
- TecAlliance / TecDoc
- Fornecedores de dados automóveis
- Serviços de consulta por matrícula
- Serviços de consulta por VIN
Não assumir que estes fornecedores disponibilizam
todas as funcionalidades ou APIs públicas.
Antes de implementar integrações reais,
confirmar:
- Disponibilidade de API
- Cobertura de matrículas portuguesas
- Licenciamento
- Custos
- Autenticação
- Limites de utilização
- Campos disponíveis
- Condições contratuais
DADOS PRETENDIDOS:
- Matrícula
- VIN
- Marca
- Modelo
- Versão
- Ano
- Motorização
- Combustível
- Cilindrada
- Potência
- Código do motor
- Tipo de caixa
- Carroçaria
- Código TecDoc
- Informações técnicas
- Referências de peças compatíveis
Apenas preencher campos efetivamente
devolvidos pelo fornecedor.
Guardar:
- Fornecedor
- Data da consulta
- Identificador externo
- Dados recebidos
- Estado da consulta
Implementar cache de consultas externas,
respeitando as condições do fornecedor.
Antes de consultar uma API externa,
pesquisar primeiro na base de dados interna.
Se o veículo já estiver identificado,
reutilizar os dados existentes.
Permitir atualizar manualmente os dados.
========================================================
9. CATÁLOGO DE SERVIÇOS
========================================================
Criar catálogo de serviços.
Exemplos:
- Mudança de óleo
- Mudança de óleo e filtros
- Substituição de pastilhas
- Substituição de discos
- Diagnóstico eletrónico
- Revisão geral
- Substituição de embraiagem
- Distribuição
- Pneus
- Alinhamento
Campos:
- ID
- Código
- Nome
- Categoria
- Descrição
- Tempo padrão
- Preço base de mão de obra
- Estado ativo/inativo
Permitir serviços personalizados.
O mesmo serviço poderá ter tempos e preços
diferentes consoante o veículo.
Preparar associação a peças e materiais.
========================================================
10. CALENDÁRIO DE MARCAÇÕES
========================================================
Este é um dos módulos centrais.
Numa primeira fase, o calendário deve funcionar
por blocos diários.
Cada dia deve estar dividido em:
MANHÃ
TARDE
Não implementar inicialmente uma agenda rígida
com intervalos obrigatórios de 15 ou 30 minutos.
Os horários da manhã e tarde devem ser configuráveis.
Exemplo:
SEGUNDA-FEIRA
MANHÃ
- Veículo A
- Veículo B
- Veículo C
TARDE
- Veículo D
- Veículo E
Cada marcação deverá incluir:
- Cliente
- Veículo
- Data
- Período
- Serviços previstos
- Tempo estimado
- Mecânico preferencial, se aplicável
- Prioridade
- Estado
- Observações
Estados iniciais:
- Pendente
- Confirmada
- Veículo recebido
- Em execução
- A aguardar peças
- Concluída
- Entregue
- Cancelada
Permitir:
- Criar marcações
- Alterar marcações
- Cancelar marcações
- Mover entre dias
- Alterar manhã/tarde
- Atribuir mecânicos
- Visualizar capacidade
- Identificar sobrecarga
Permitir drag-and-drop no desktop.
No smartphone, disponibilizar também
ações acessíveis por toque, sem depender
exclusivamente de drag-and-drop.
========================================================
11. SEPARAÇÃO ENTRE MARCAÇÃO E PLANEAMENTO
========================================================
Distinguir dois conceitos:
MARCAÇÃO:
Compromisso com o cliente.
PLANEAMENTO:
Organização interna dos trabalhos.
Exemplo:
O cliente entrega o veículo terça-feira de manhã.
A reparação poderá ser executada
terça-feira à tarde ou quarta-feira de manhã.
Criar entidades separadas:
Appointment
WorkSchedule
Uma marcação poderá originar vários trabalhos.
Os trabalhos poderão ser distribuídos
por diferentes períodos ou dias.
Não assumir que o período de entrega
do veículo corresponde ao período de execução.
========================================================
12. CAPACIDADE DA OFICINA
========================================================
O sistema deverá calcular a capacidade
de trabalho disponível.
Considerar:
- Número de mecânicos
- Horários de trabalho
- Ausências
- Férias
- Indisponibilidades
- Trabalhos já planeados
Exemplo:
3 mecânicos disponíveis.
Cada mecânico trabalha 4 horas de manhã.
Capacidade:
12 horas-homem.
Trabalhos previstos:
15 horas-homem.
Resultado:
Sobrecarga de 3 horas-homem.
Apresentar:
- Capacidade disponível
- Capacidade ocupada
- Percentagem de ocupação
- Horas em excesso
- Horas livres
Utilizar cores:
Verde:
Capacidade confortável.
Amarelo:
Capacidade próxima do limite.
Vermelho:
Capacidade excedida.
Os limites devem ser configuráveis.
IMPORTANTE:
Distinguir tempo decorrido de horas-homem.
Um trabalho executado por dois mecânicos
durante uma hora poderá representar
duas horas-homem.
O cálculo deve evitar contabilização duplicada.
========================================================
13. CALENDÁRIO PARA TELEVISÃO
========================================================
Criar uma interface específica:
/tv
Esta interface será apresentada numa televisão
através de navegador web.
Características:
- Ecrã completo
- Texto grande
- Elevada legibilidade
- Atualização automática
- Vista diária
- Vista semanal
- Separação manhã/tarde
- Cores por estado
- Indicadores de atraso
- Indicadores de progresso
Apresentar:
- Matrícula
- Veículo
- Serviço
- Mecânico
- Estado
- Tempo previsto
- Progresso
Exemplo:
MANHÃ
12-AB-34
Mudança de óleo e filtros
João
EM EXECUÇÃO
45-CD-67
Substituição de travões
Pedro
AGUARDA PEÇAS
TARDE
78-EF-90
Diagnóstico
João
CONFIRMADO
A interface deverá atualizar automaticamente
quando ocorrerem alterações.
Utilizar SSE ou WebSockets.
Implementar reconexão automática.
Não permitir edição neste ecrã.
Criar autenticação própria para dispositivos TV.
Não apresentar dados pessoais desnecessários.
========================================================
14. ORÇAMENTOS
========================================================
Criar módulo de orçamentos.
Campos:
- Número
- Cliente
- Veículo
- Data
- Validade
- Estado
- Observações
Linhas:
- Serviço
- Descrição
- Quantidade
- Tempo estimado
- Preço da mão de obra
- Peças
- Preço das peças
- Desconto
- IVA
- Total
Estados:
- Rascunho
- Enviado
- Aprovado
- Rejeitado
- Expirado
Permitir:
- Criar
- Editar
- Duplicar
- Enviar
- Aprovar
- Rejeitar
- Gerar PDF
- Converter em folha de obra
Guardar snapshots dos preços e impostos
utilizados no orçamento.
Não alterar retroativamente orçamentos
aprovados quando os preços de tabela mudarem.
========================================================
15. ESTIMATIVAS INTELIGENTES DE TEMPO
========================================================
FUNCIONALIDADE CENTRAL.
O sistema deverá aprender com os tempos
reais de execução de trabalhos anteriores.
Não utilizar exclusivamente tempos fixos.
Exemplo:
Mudança de óleo e filtros.
Histórico:
30 minutos
60 minutos
90 minutos
Tempo sugerido:
60 minutos.
Utilizar inicialmente métodos estatísticos
explicáveis, sem necessidade de modelos
complexos de machine learning.
O algoritmo deverá considerar:
- Tipo de serviço
- Marca
- Modelo
- Motorização
- Histórico real de execução
- Número de amostras
Hierarquia:
1. Mesmo serviço e mesma motorização
2. Mesmo serviço e mesmo modelo
3. Mesmo serviço e mesma marca
4. Histórico geral do serviço
5. Tempo padrão manual
A correspondência de motorização deve
considerar também a identificação correta
do veículo, evitando comparar motores
de veículos incompatíveis.
Utilizar preferencialmente a mediana.
Apresentar também:
- Média
- Mínimo
- Máximo
- Número de execuções
- Indicador de fiabilidade
Número mínimo inicial sugerido:
5 execuções válidas.
Se existirem menos de 5 execuções,
apresentar estimativa provisória.
Identificar valores extremos.
Não eliminar automaticamente valores extremos.
Não aprender com:
- Orçamentos
- Estimativas sugeridas
- Trabalhos não concluídos
- Tempos de espera
Aprender apenas com tempos reais válidos.
Guardar:
- Tempo sugerido
- Tempo definido pelo operador
- Tempo real
- Data da estimativa
- Histórico utilizado
- Versão do algoritmo
O operador poderá sempre alterar o tempo.
========================================================
16. ESTIMATIVAS INTELIGENTES DE PREÇO
========================================================
FUNCIONALIDADE CENTRAL.
Além do tempo, o sistema deverá sugerir
o preço de cada serviço.
O algoritmo de preços deve ser independente
do algoritmo de tempos.
DIFERENÇA FUNDAMENTAL:
TEMPO:
Aprender com o histórico real de execuções.
PREÇO:
Analisar apenas os últimos X trabalhos
semelhantes.
O valor X deve ser configurável.
Valor inicial sugerido:
5 trabalhos.
Os trabalhos devem ser ordenados
pela data de conclusão.
Hierarquia de comparação:
1. Mesmo serviço, marca, modelo e motorização
2. Mesmo serviço, marca e modelo
3. Mesmo serviço e marca
4. Mesmo serviço, independentemente do veículo
Utilizar o nível mais específico com
amostras suficientes.
Se não existirem amostras suficientes,
apresentar uma sugestão provisória
e identificar o nível utilizado.
Considerar:
- Serviço
- Marca
- Modelo
- Motorização
- Data
- Mão de obra
- Peças
- Descontos
- IVA
- Valor final
Utilizar preferencialmente a mediana
dos últimos X preços comparáveis.
Exemplo:
BMW 320d
Mudança de óleo e filtros
Últimos preços:
145 €
155 €
140 €
150 €
160 €
Preço sugerido:
150 €
Apresentar:
- Preço sugerido
- Número de trabalhos analisados
- Média
- Mediana
- Mínimo
- Máximo
- Datas dos trabalhos
- Nível de semelhança
- Indicador de fiabilidade
Distinguir:
PREÇO DE MÃO DE OBRA
PREÇO DAS PEÇAS
PREÇO TOTAL
Não misturar valores com IVA e sem IVA.
Não misturar moedas.
Comparar apenas serviços com âmbito equivalente.
Não incluir:
- Orçamentos rejeitados
- Orçamentos não executados
- Trabalhos anulados
- Valores inválidos
Permitir sinalizar trabalhos excecionais.
Não eliminar o histórico original.
Guardar:
- Preço sugerido
- Preço escolhido pelo operador
- Preço efetivamente cobrado
- Trabalhos utilizados como referência
- Data da estimativa
- Versão do algoritmo
Preparar atualização futura dos preços
das peças com base em fornecedores.
Não substituir automaticamente preços
atuais por preços históricos.
O operador poderá sempre alterar o preço.
Nunca atualizar preços automaticamente
sem confirmação.
========================================================
17. FOLHAS DE OBRA
========================================================
Cada folha de obra deverá possuir:
- Número
- Cliente
- Veículo
- Quilometragem de entrada
- Data de entrada
- Data prevista de conclusão
- Data real de conclusão
- Estado
- Mecânico responsável
- Serviços
- Peças
- Observações
Cada serviço deverá guardar:
- Tempo estimado
- Tempo aprovado
- Tempo real
- Preço previsto
- Preço aprovado
- Preço final
- Mecânico
- Estado
Permitir:
- Iniciar
- Pausar
- Retomar
- Concluir
Guardar intervalos reais de trabalho.
Criar entidade:
WorkSession
Campos:
- WorkOrderServiceId
- MechanicId
- StartedAt
- EndedAt
- Duration
- Status
Evitar sessões duplicadas ou sobrepostas
para o mesmo mecânico, salvo regra
operacional explicitamente definida.
Distinguir:
- Tempo de execução
- Tempo de espera
- Tempo total de permanência
- Horas-homem
Permitir vários mecânicos no mesmo trabalho.
Guardar histórico de alterações.
========================================================
18. RECEÇÃO DE VEÍCULOS
========================================================
Criar um processo simples de receção.
Fluxo:
1. Identificar cliente.
2. Identificar veículo.
3. Confirmar matrícula.
4. Registar quilometragem.
5. Registar data/hora de entrada.
6. Fotografar veículo.
7. Registar danos existentes.
8. Confirmar serviços solicitados.
9. Associar marcação.
10. Criar ou atualizar folha de obra.
Permitir fotografias de:
- Frente
- Traseira
- Laterais
- Interior
- Danos específicos
Guardar fotografias associadas
à receção e à folha de obra.
Preparar confirmação digital da receção
numa fase futura.
========================================================
19. COMUNICAÇÃO COM CLIENTES
========================================================
Criar arquitetura modular.
Canais previstos:
- SMS
- WhatsApp
- Telegram
- Email
Criar interface:
NotificationProvider
Implementações futuras:
SmsProvider
WhatsAppProvider
TelegramProvider
EmailProvider
Não integrar todos os fornecedores
na primeira fase.
Eventos:
- Marcação criada
- Marcação confirmada
- Lembrete
- Orçamento disponível
- Orçamento aprovado
- Reparação iniciada
- Reparação concluída
- Veículo pronto
- Veículo entregue
Criar templates configuráveis.
Exemplo:
"Olá {cliente}, informamos que o veículo
{matricula} está pronto para levantamento."
Guardar:
- Canal
- Destinatário
- Template
- Data
- Estado
- Identificador externo
- Erros
Implementar:
- Fila de envio
- Retry
- Idempotência
- Histórico
- Preferências de comunicação
Respeitar RGPD e requisitos
dos fornecedores de mensagens.
========================================================
20. INTEGRAÇÃO FUTURA COM FATURAÇÃO
========================================================
Preparar integração por API com
software externo de faturação.
Não implementar já um fornecedor concreto.
Criar interface:
BillingProvider
Operações:
- createCustomer()
- getCustomer()
- createInvoice()
- getInvoiceStatus()
- getInvoiceDocument()
A faturação deverá partir de uma
folha de obra concluída e validada.
Enviar:
- Cliente
- NIF
- Serviços
- Quantidades
- Preços
- Peças
- Descontos
- IVA
- Totais
- Referência da folha de obra
Guardar:
- ID interno
- ID externo
- Estado
- Data
- Resposta
- Erros
Implementar idempotência.
Evitar criação duplicada de faturas.
Não considerar uma fatura emitida
sem confirmação do sistema externo.
A aplicação não deverá emitir documentos
fiscais por conta própria.
A emissão deverá ocorrer através
do software externo apropriado.
========================================================
21. DASHBOARD
========================================================
Criar dashboard operacional.
Indicadores:
- Marcações de hoje
- Veículos recebidos
- Trabalhos em execução
- Trabalhos atrasados
- Trabalhos concluídos
- Orçamentos pendentes
- Ocupação da oficina
- Horas previstas
- Horas reais
- Diferença entre previsto e real
Permitir filtros por:
- Dia
- Semana
- Mês
- Oficina
- Mecânico
- Tipo de serviço
Apresentar gráficos simples.
========================================================
22. PLANEAMENTO INTELIGENTE
========================================================
Preparar um motor de planeamento.
O sistema deverá identificar:
- Sobrecarga
- Capacidade livre
- Trabalhos atrasados
- Conflitos de disponibilidade
Numa fase futura, deverá sugerir:
- Melhor período para executar um trabalho
- Redistribuição entre manhã e tarde
- Reatribuição de mecânicos
- Ajustes com base nos tempos históricos
Não alterar marcações automaticamente.
As sugestões deverão ser aprovadas
pelo operador.
Distinguir compromissos com clientes
de planeamento interno.
========================================================
23. MODELO DE DADOS
========================================================
Propor um modelo relacional normalizado.
Entidades principais:
Workshop
User
Role
UserWorkshopRole
Customer
Vehicle
VehicleOwnership
VehicleMileageHistory
VehiclePhoto
VehicleIdentification
VehicleDataLookup
VehicleRecognitionResult
ServiceCatalog
Part
Appointment
AppointmentService
WorkSchedule
Quote
QuoteLine
WorkOrder
WorkOrderService
WorkSession
WorkOrderPart
MechanicAvailability
MechanicAbsence
ServiceTimeEstimate
ServicePriceEstimate
EstimateSource
EstimateAlgorithmVersion
Notification
NotificationTemplate
NotificationPreference
BillingIntegration
BillingDocument
AuditLog
A lista é inicial e poderá ser ajustada
mediante justificação técnica.
Utilizar:
- UUID
- Foreign keys
- Índices
- Constraints
- Timestamps
- Transações
- Migrations
Evitar duplicação desnecessária de dados.
Preservar snapshots de documentos históricos.
Garantir isolamento por oficina.
========================================================
24. INTERFACE MOBILE-FIRST
========================================================
A interface deverá ser otimizada
primeiro para smartphones.
No smartphone:
- Navegação inferior
- Botões grandes
- Cartões de marcações
- Ações rápidas
- Pesquisa acessível
- Formulários simples
- Câmara integrada
- Poucos passos por operação
No desktop:
- Menu lateral
- Calendário expandido
- Tabelas
- Filtros
- Dashboard
Criar páginas principais:
/dashboard
/calendar
/appointments
/customers
/vehicles
/quotes
/work-orders
/services
/mechanics
/reports
/settings
/tv
Criar estados visuais consistentes.
Utilizar componentes reutilizáveis.
Garantir acessibilidade.
========================================================
25. SEGURANÇA E RGPD
========================================================
Implementar:
- Autenticação segura
- RBAC no backend
- Validação de inputs
- Isolamento entre oficinas
- Logs de auditoria
- Gestão segura de segredos
- Controlo de acesso a fotografias
- Proteção de dados pessoais
- Políticas de retenção
- Backups
- Recuperação de dados
Não guardar passwords ou tokens
diretamente no código.
Não expor credenciais no frontend.
Preparar a aplicação para cumprimento
das obrigações aplicáveis do RGPD.
========================================================
26. TESTES E QUALIDADE
========================================================
Criar testes para:
- Autenticação
- Permissões
- Isolamento entre oficinas
- Gestão de clientes
- Gestão de veículos
- Duplicação de matrículas
- Marcações
- Cálculo de capacidade
- Orçamentos
- Cálculo de IVA
- Folhas de obra
- Sessões de trabalho
- Estimativas de tempo
- Estimativas de preço
- Reconhecimento de veículos
- Integrações externas
- Idempotência da faturação
Utilizar dados fictícios apenas
em ambientes de teste.
Identificar claramente mocks e fixtures.
========================================================
27. FASES DE DESENVOLVIMENTO
========================================================
FASE 1 - FUNDAÇÕES
- Criar projeto
- Configurar PostgreSQL
- Configurar Prisma
- Criar autenticação
- Criar permissões
- Criar layout
- Criar gestão de oficinas
- Configurar Docker
FASE 2 - DADOS PRINCIPAIS
- Clientes
- Veículos
- Mecânicos
- Catálogo de serviços
- Disponibilidade
FASE 3 - MARCAÇÕES E PLANEAMENTO
- Calendário
- Manhã/tarde
- Marcações
- Planeamento interno
- Capacidade
- Estados
- Vista TV
FASE 4 - ORÇAMENTOS
- Criação
- Linhas
- Preços
- IVA
- PDF
- Aprovação
- Conversão
FASE 5 - FOLHAS DE OBRA
- Receção
- Reparações
- Mecânicos
- Registo de tempos
- Peças
- Conclusão
FASE 6 - ESTIMATIVAS INTELIGENTES
- Motor de tempos
- Motor de preços
- Histórico
- Estatísticas
- Sugestões
- Ajustes manuais
FASE 7 - IDENTIFICAÇÃO AUTOMÁTICA
- Captura de fotografia
- OCR
- Identificação visual
- Consulta por matrícula
- Consulta por VIN
- Cache
- Confirmação manual
FASE 8 - COMUNICAÇÕES
- Templates
- Histórico
- Email
- Preparação SMS
- Preparação WhatsApp
- Preparação Telegram
FASE 9 - INTEGRAÇÕES
- Interface de faturação
- API
- Webhooks
- Gestão de erros
- Idempotência
FASE 10 - OTIMIZAÇÃO
- Dashboard avançado
- Planeamento inteligente
- Análise de produtividade
- Melhorias de estimativas
- Otimização de desempenho
========================================================
28. REGRAS DE DESENVOLVIMENTO
========================================================
Não desenvolver tudo de uma vez.
Não criar apenas interfaces sem backend funcional.
Não utilizar dados hardcoded em produção.
Não inventar respostas de APIs externas.
Não apresentar integrações simuladas
como funcionalidades reais.
Não modificar módulos concluídos
sem necessidade técnica.
Manter código organizado por domínio.
Utilizar TypeScript com tipagem rigorosa.
Criar migrations.
Criar testes.
Documentar decisões técnicas.
Preservar compatibilidade entre módulos.
Não introduzir dependências desnecessárias.
========================================================
29. PRIMEIRA TAREFA
========================================================
ANTES DE ESCREVER QUALQUER CÓDIGO:
Quero que analises todos os requisitos.
Depois apresenta:
1. Resumo funcional do sistema.
2. Arquitetura técnica recomendada.
3. Estrutura de pastas proposta.
4. Modelo relacional da base de dados.
5. Relações entre as entidades.
6. Fluxos principais:
   - Criar cliente
   - Identificar veículo por fotografia
   - Consultar veículo por matrícula
   - Criar marcação
   - Criar orçamento
   - Sugerir tempo
   - Sugerir preço
   - Converter orçamento em folha de obra
   - Executar reparação
   - Concluir folha de obra
   - Preparar faturação externa
7. Estratégia de isolamento entre oficinas.
8. Estratégia de autenticação e permissões.
9. Arquitetura dos três motores:
   - Time Estimation Engine
   - Price Estimation Engine
   - Vehicle Identification Engine
10. Estratégia de integração com fornecedores externos.
11. Riscos técnicos e dependências.
12. Plano de desenvolvimento incremental.
13. Decisões que precisam da minha aprovação.
Para cada decisão importante, apresenta:
- Opções
- Vantagens
- Desvantagens
- Recomendação
NÃO ESCREVAS CÓDIGO NESTA PRIMEIRA ETAPA.
Quero primeiro validar a arquitetura,
o modelo de dados e o plano de desenvolvimento.
Depois da minha aprovação,
avançaremos fase a fase.
O objetivo final é construir uma aplicação
profissional, realmente utilizável numa
oficina automóvel, com capacidade de evolução
para uma plataforma inteligente de gestão.