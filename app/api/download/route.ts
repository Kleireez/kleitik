import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const { url } = await req.json();

    if (!url || !url.includes("tiktok.com")) {
      return NextResponse.json(
        { error: "Masukkan link TikTok yang valid." },
        { status: 400 }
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
        { status: 404 }
      );
    }

    const d = result.data;

    return NextResponse.json({
      id: d.id || String(Date.now()),
      sourceUrl: url,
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
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan pada server." },
      { status: 500 }
    );
  }
}