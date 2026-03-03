/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  images: {
    unoptimized: true,
  },
};

const assetPrefix = nextConfig.output === "export" ? "./" : "";

module.exports = {
  ...nextConfig,
  assetPrefix,
  trailingSlash: true,
};
