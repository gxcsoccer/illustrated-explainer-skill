/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // 生成的 PNG 是内容寻址的（id = 内容指纹），可以永久缓存。
  async headers() {
    return [
      {
        source: "/generated/:path*.png",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default nextConfig;
