import type { NextConfig } from "next";

const config: NextConfig = {
  // O pacote postgres e o PGlite rodam só no servidor.
  serverExternalPackages: ["postgres", "@electric-sql/pglite"],
  poweredByHeader: false,
};

export default config;
