import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  experimental: { serverActions: { bodySizeLimit: "4gb" } },
  headers: async () => [
    { source: "/editor/:file*.wasm", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    { source: "/editor/index.html", headers: [{ key: "Cache-Control", value: "no-cache" }] },
  ],
};

export default config;
