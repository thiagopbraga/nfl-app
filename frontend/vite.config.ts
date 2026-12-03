import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  const explicitUrl = env.VITE_SITE_URL?.trim();
  const appDomain = env.APP_DOMAIN?.trim();

  let siteUrl = "https://nfl.devthiagobraga.com.br";
  if (explicitUrl && /^https?:\/\//i.test(explicitUrl)) {
    siteUrl = explicitUrl.replace(/\/+$/, "");
  } else if (appDomain && !appDomain.startsWith(":")) {
    siteUrl = `https://${appDomain.replace(/^https?:\/\//i, "").replace(/\/+$/, "")}`;
  }

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: "html-site-url-transform",
        transformIndexHtml(html) {
          return html.replaceAll("https://nfl.devthiagobraga.com.br", siteUrl);
        },
      },
      VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png"],
      manifest: {
        name: "Gridiron Hub — NFL App",
        short_name: "Gridiron Hub",
        lang: "pt-BR",
        description:
          "Jogos da NFL, histórico, times, notícias bilíngues e onde assistir no Brasil e EUA.",
        theme_color: "#090d16",
        background_color: "#090d16",
        display: "standalone",
        start_url: "/",
        icons: [
          {
            src: "/icons/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/icons/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
          {
            src: "/icons/icon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any",
          },
        ],
      },
      workbox: {
        importScripts: ["/sw-push.js"],
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/a\.espncdn\.com\/i\/teamlogos\/.*/i,
            handler: "CacheFirst",
            options: {
              cacheName: "nfl-team-logos",
              expiration: {
                maxEntries: 64,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
            },
          },
        ],
      },
    }),
  ],
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
  };
});
