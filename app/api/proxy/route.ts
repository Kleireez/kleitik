import { NextResponse } from "next/server";

const ALLOWED_DOMAINS = [
  "tikwm.com",
  "tiktokcdn.com",
  "tiktokcdn-us.com",
  "tiktokcdn-eu.com",
  "tiktokcdn-in.com",
  "tiktokv.com",
  "muscdn.com",
  "byteoversea.com",
  "ibyteimg.com",
  "ttwstatic.com",
  "akamaized.net",
];

function isAllowedUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;

    const host = parsed.hostname.toLowerCase();
    return ALLOWED_DOMAINS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`),
    );
  } catch {
    return false;
  }
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const fileUrl = searchParams.get("url");
  const rawFilename = searchParams.get("filename") || "kleitik-download.mp4";

  if (!fileUrl || !isAllowedUrl(fileUrl)) {
    return NextResponse.json(
      { error: "URL tidak valid atau tidak diizinkan." },
      { status: 403 },
    );
  }

  // Sanitasi nama file agar aman di header HTTP
  const safeFilename = rawFilename.replace(/[^a-zA-Z0-9._@-]/g, "_");

  try {
    const response = await fetch(fileUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0",
      },
    });

    if (!response.ok || !response.body) {
      throw new Error("Gagal mengambil file");
    }

    const contentType =
      response.headers.get("content-type") || "application/octet-stream";
    const contentLength = response.headers.get("content-length");

    const headers: Record<string, string> = {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${safeFilename}"`,
      "Cache-Control": "no-store",
    };

    if (contentLength) {
      headers["Content-Length"] = contentLength;
    }

    return new NextResponse(response.body, { headers });
  } catch {
    return NextResponse.json(
      { error: "Gagal mengunduh file" },
      { status: 500 },
    );
  }
}
