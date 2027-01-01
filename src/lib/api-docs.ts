export const API_DOCUMENTATION = {
  name: "Garavio Manager API",
  version: "1",
  authentication: "Authorization: Bearer <chave>",
  notes: [
    "A chave fica associada a uma oficina e só acede aos dados dessa oficina.",
    "A faturação só é pedida a partir de uma folha de obra concluída e validada.",
    "O Garavio envia o pedido ao software externo. A aplicação não emite documentos fiscais.",
    "Uma fatura só fica emitida depois de confirmação do software externo.",
    "Enquanto não houver software e credenciais em Integrações, os pedidos ficam registados como indisponíveis.",
  ],
  endpoints: [
    { method: "GET", path: "/api/v1", auth: false, description: "Documentação da API." },
    { method: "GET", path: "/api/v1/clientes", scope: "customers.read", description: "Lista clientes da oficina." },
    { method: "GET", path: "/api/v1/veiculos", scope: "vehicles.read", description: "Lista veículos da oficina." },
    { method: "GET", path: "/api/v1/folhas", scope: "work_orders.read", description: "Lista folhas de obra." },
    { method: "GET", path: "/api/v1/folhas/{id}", scope: "work_orders.read", description: "Detalhe de uma folha de obra." },
    { method: "GET", path: "/api/v1/faturacao", scope: "billing.read", description: "Lista pedidos de faturação." },
    {
      method: "POST",
      path: "/api/v1/folhas/{id}/faturacao",
      scope: "billing.write",
      description:
        "Pede ao Garavio que envie a folha validada ao software externo de faturação. Aceita Idempotency-Key.",
    },
    {
      method: "POST",
      path: "/api/webhooks/faturacao",
      auth: "HMAC SHA-256 com o segredo gravado em Integrações",
      description: "Recebe a confirmação do software externo. Exige X-Garavio-Workshop e X-Garavio-Signature.",
    },
  ],
} as const;
