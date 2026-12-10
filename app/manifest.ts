import type { MetadataRoute } from "next";

type ExtendedManifest = MetadataRoute.Manifest & {
  share_target?: {
    action: string;
    method?: "GET" | "POST";
    enctype?: string;
    params: {
      title?: string;
      text?: string;
      url?: string;
    };
  };
};

export default function manifest(): ExtendedManifest {
  return {
    name: "kleitik — TikTok & Instagram Downloader",
    short_name: "kleitik",
    description:
      "Unduh video HD, foto, reels, dan story TikTok & Instagram tanpa watermark.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#09090B",
    theme_color: "#09090B",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
    share_target: {
      action: "/",
      method: "GET",
      params: {
        title: "title",
        text: "text",
        url: "url",
      },
    },
  };
}
