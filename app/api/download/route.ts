import { NextResponse } from "next/server";
import { fetchInstagramMedia } from "@/lib/instagram";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const url = typeof body?.url === "string" ? body.url.trim() : "";

    if (!url) {
      return NextResponse.json(
        { error: "Masukkan tautan TikTok atau Instagram yang valid." },
        { status: 400 },
      );
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return NextResponse.json(
        { error: "Format tautan tidak valid." },
        { status: 400 },
      );
    }

    // 1. Cek Instagram terlebih dahulu (SEBELUM validasi TikTok)
    const isInstagram = /(?:^|\.)(?:instagram\.com|instagr\.am)$/i.test(
      parsedUrl.hostname,
    );

    if (isInstagram) {
      const data = await fetchInstagramMedia(url);
      return NextResponse.json(data);
    }

    // 2. Jika bukan Instagram, baru validasi TikTok
    if (!parsedUrl.hostname.toLowerCase().includes("tiktok.com")) {
      return NextResponse.json(
        { error: "Masukkan tautan TikTok atau Instagram yang valid." },
        { status: 400 },
      );
    }

    const params = new URLSearchParams();
    params.append("url", url);
    params.append("hd", "1");

    const response = await fetch("https://www.tikwm.com/api/", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "Mozilla/5.0",
      },
      body: params.toString(),
    });

    const result = await response.json();

    if (result.code !== 0 || !result.data) {
      return NextResponse.json(
        { error: "Video tidak ditemukan atau akun bersifat privat." },
        { status: 404 },
      );
    }

    const d = result.data;

    return NextResponse.json({
      id: d.id || String(Date.now()),
      sourceUrl: url,
      platform: "tiktok",
      title: d.title,
      author: d.author?.nickname || "Tanpa Nama",
      username: d.author?.unique_id || d.author?.nickname || "tiktok",
      cover: d.cover,
      hdVideo: d.hdplay || null,
      sdVideo: d.play,
      hdSize: d.hd_size ? (d.hd_size / (1024 * 1024)).toFixed(2) + " MB" : null,
      sdSize: d.size ? (d.size / (1024 * 1024)).toFixed(2) + " MB" : null,
      music: d.music,
      images: d.images || [],
    });
  } catch (err) {
    console.error("Download API Error:", err);
    const message =
      err instanceof Error ? err.message : "Terjadi kesalahan pada server.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
