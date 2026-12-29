/** @type {import("next").NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: "standalone",
  // Nothing here needs image resizing, and the optimizer has had serious security bugs.
  images: { unoptimized: true },
  // The code came from a repo that builds with these checks on; keep lint out of the image build.
  eslint: { ignoreDuringBuilds: true },
};

module.exports = nextConfig;
