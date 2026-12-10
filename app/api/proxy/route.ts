import { NextResponse } from "next/server";

const ALLOWED_HOSTS = [
  "tikwm.com",
  "tiktokcdn.com",
  "tiktokcdn-us.com",
  "tiktokv.com",
  "muscdn.com",
  "ibytedtos.com",
  // Tambahkan domain CDN Instagram berikut:
  "cdninstagram.com",
  "fbcdn.net",
  "instagram.com",
];

function isAllowedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return ALLOWED_HOSTS.some(
    (allowed) => host === allowed || host.endsWith(`.${allowed}`),
  );
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const targetUrl = searchParams.get("url");
  const filename = searchParams.get("filename") || "kleitik-media";

  if (!targetUrl) {
    return NextResponse.json({ error: "URL tidak valid." }, { status: 400 });
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(targetUrl);
  } catch {
    return NextResponse.json(
      { error: "Format URL tidak valid." },
      { status: 400 },
    );
  }

  if (!isAllowedHost(parsedUrl.hostname)) {
    return NextResponse.json(
      { error: "Domain media tidak diizinkan." },
      { status: 403 },
    );
  }

  const isInstagram =
    parsedUrl.hostname.includes("instagram") ||
    parsedUrl.hostname.includes("fbcdn");

  const upstream = await fetch(targetUrl, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Referer: isInstagram
        ? "https://www.instagram.com/"
        : "https://www.tiktok.com/",
    },
    cache: "no-store",
  });

  if (!upstream.ok || !upstream.body) {
    return NextResponse.json(
      { error: `Gagal mengambil media dari server asal (${upstream.status}).` },
      { status: upstream.status || 502 },
    );
  }

  const contentType =
    upstream.headers.get("content-type") || "application/octet-stream";
  const safeFilename = filename.replace(/[^a-zA-Z0-9._@-]/g, "_");

  return new NextResponse(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${safeFilename}"`,
      "Cache-Control": "no-store",
    },
  });
}
