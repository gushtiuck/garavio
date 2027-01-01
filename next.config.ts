import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  output: "standalone",
  // A identificação passou para dentro dos veículos; os endereços antigos continuam a abrir.
  redirects: async () => [
    { source: "/identificacao", destination: "/veiculos", permanent: false },
    {
      source: "/identificacao/nova",
      destination: "/veiculos/fotografia",
      permanent: false,
    },
    {
      source: "/identificacao/:id",
      destination: "/veiculos/fotografia/:id",
      permanent: false,
    },
  ],
  serverExternalPackages: ["argon2", "pg", "@prisma/adapter-pg", "ws", "pdfkit", "tesseract.js", "sharp", "nodemailer", "unpdf"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
