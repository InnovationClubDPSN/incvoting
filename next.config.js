/** @type {import('next').NextConfig} */
const nextConfig = {
  // Static frontend, dynamic /api routes — same split as the original
  // Vercel static+serverless project, now served by Next.js itself.
  reactStrictMode: true,
};

module.exports = nextConfig;
