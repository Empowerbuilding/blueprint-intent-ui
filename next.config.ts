import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: 'standalone',
  // AGENTS.md at the root is the repository's own rule file. Without this, `next dev` writes a block of
  // its own into it when it finds a coding agent (work order of 14 December 2026, second part).
  agentRules: false,
  /* config options here */
  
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
