import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: false, // one WebGL context, one render loop
  devIndicators: false,
  transpilePackages: ["three"],
};

export default config;
