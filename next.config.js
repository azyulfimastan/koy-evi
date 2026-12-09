/** @type {import('next').NextConfig} */
module.exports = {
  reactStrictMode: true,
  // ürün fotoğrafları (Arçelik, İstikbal, Koçtaş) 3D eşyalara kaplanır
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "www.arcelik.com.tr" },
      { protocol: "https", hostname: "www.istikbal.com.tr" },
      { protocol: "https", hostname: "koctas-img.mncdn.com" },
    ],
    formats: ["image/webp"],
  },
};
