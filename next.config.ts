import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Les adreces antigues del bingo porten a la quina
  async redirects() {
    return [
      { source: "/bingo", destination: "/quina", permanent: false },
      { source: "/admin/bingo", destination: "/admin/quina", permanent: false },
    ];
  },
};

export default nextConfig;
