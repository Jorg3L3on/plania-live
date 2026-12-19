import type { MetadataRoute } from "next";

/** Served at /manifest.webmanifest (outside the proxy's matcher). Icons are made by `scripts/make-icons.mjs`. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Plania Light",
    short_name: "Light",
    description: "Una ventana de solo lectura a Plania, y un buzón de ideas.",
    lang: "es",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    // The night floor (light.css --bg-base): the manifest takes one colour, and night is the default look.
    background_color: "#0a1022",
    theme_color: "#0a1022",
    icons: [
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      {
        name: "Dejar una idea",
        short_name: "Idea",
        url: "/ideas#nueva",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Salud",
        url: "/salud",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
