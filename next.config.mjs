/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  serverExternalPackages: [
    '@tensorflow/tfjs',
    '@tensorflow-models/coco-ssd',
    '@tensorflow-models/blazeface',
  ],
}

export default nextConfig
