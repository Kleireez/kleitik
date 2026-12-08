"use client";

import { useState, useEffect, FormEvent } from "react";

interface VideoData {
  id: string;
  sourceUrl: string;
  title: string;
  author: string;
  username: string;
  cover: string;
  hdVideo: string | null;
  sdVideo: string;
  hdSize: string | null;
  sdSize: string | null;
  music?: string;
  images?: string[];
}

interface HistoryItem {
  id: string;
  sourceUrl: string;
  title: string;
  author: string;
  cover: string;
  isPhoto: boolean;
  savedAt: string;
}

const HISTORY_KEY = "kleitik_history";
const MAX_HISTORY = 8;

export default function Home() {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [downloadingAll, setDownloadingAll] = useState(false);
  const [error, setError] = useState("");
  const [videoData, setVideoData] = useState<VideoData | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  // Menyimpan progres tiap tombol: { "hd": 45, "sd": 100, "img-0": null }
  const [progressMap, setProgressMap] = useState<Record<string, number | null>>(
    {},
  );

  // Muat riwayat dari localStorage saat komponen mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(HISTORY_KEY);
      if (saved) setHistory(JSON.parse(saved));
    } catch {
      // Abaikan jika storage korup/tidak tersedia
    }
  }, []);

  const saveToHistory = (data: VideoData) => {
    const newItem: HistoryItem = {
      id: data.id,
      sourceUrl: data.sourceUrl,
      title: data.title || "Konten TikTok",
      author: data.author,
      cover: data.cover,
      isPhoto: Boolean(data.images && data.images.length > 0),
      savedAt: new Date().toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
      }),
    };

    setHistory((prev) => {
      const filtered = prev.filter((item) => item.id !== newItem.id);
      const updated = [newItem, ...filtered].slice(0, MAX_HISTORY);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
      return updated;
    });
  };

  const clearHistory = () => {
    setHistory([]);
    localStorage.removeItem(HISTORY_KEY);
  };

  const removeHistoryItem = (id: string) => {
    setHistory((prev) => {
      const updated = prev.filter((item) => item.id !== id);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
      return updated;
    });
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setUrl(text);
    } catch {
      setError("Izin clipboard ditolak. Silakan tempel manual (Ctrl+V).");
    }
  };

  const fetchContent = async (targetUrl: string) => {
    setLoading(true);
    setError("");
    setVideoData(null);

    try {
      const res = await fetch("/api/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: targetUrl }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Gagal mengambil konten.");
      } else {
        setVideoData(data);
        saveToHistory(data);
      }
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    await fetchContent(url.trim());
  };

  // Membuat prefix nama file yang rapi: kleitik-@username-idvideo
  const getBaseFilename = (data: VideoData) => {
    const cleanUser = (data.username || "user")
      .replace(/^@/, "")
      .replace(/[^a-zA-Z0-9._-]/g, "");
    const cleanId = (data.id || Date.now().toString()).slice(-10);
    return `kleitik-@${cleanUser}-${cleanId}`;
  };

  // Download via stream agar bisa menampilkan progres 0-100%
  const downloadWithProgress = async (
    key: string,
    fileUrl: string,
    filename: string,
  ) => {
    if (key in progressMap) return;

    setProgressMap((prev) => ({ ...prev, [key]: 0 }));

    try {
      const proxyUrl = `/api/proxy?url=${encodeURIComponent(
        fileUrl,
      )}&filename=${encodeURIComponent(filename)}`;

      const res = await fetch(proxyUrl);
      if (!res.ok || !res.body) throw new Error("Download gagal");

      const contentLength = Number(res.headers.get("content-length") || 0);
      const reader = res.body.getReader();
      const chunks: BlobPart[] = [];
      let received = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        if (value) {
          chunks.push(value);
          received += value.length;

          if (contentLength > 0) {
            const percent = Math.min(
              99,
              Math.round((received / contentLength) * 100),
            );
            setProgressMap((prev) => ({ ...prev, [key]: percent }));
          } else {
            // null berarti ukuran total tidak dikirim server (mode indeterminate)
            setProgressMap((prev) => ({ ...prev, [key]: null }));
          }
        }
      }

      const blob = new Blob(chunks);
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
    } catch {
      setError(`Gagal mengunduh ${filename}. Coba ulangi.`);
    } finally {
      setProgressMap((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleDownloadAllImages = async () => {
    if (!videoData?.images?.length) return;
    setDownloadingAll(true);
    const base = getBaseFilename(videoData);

    for (let i = 0; i < videoData.images.length; i++) {
      await downloadWithProgress(
        `img-${i}`,
        videoData.images[i],
        `${base}-foto-${i + 1}.jpg`,
      );
      await new Promise((resolve) => setTimeout(resolve, 300));
    }

    setDownloadingAll(false);
  };

  const renderProgressLabel = (key: string, defaultLabel: string) => {
    if (!(key in progressMap)) return defaultLabel;
    const val = progressMap[key];
    return val === null ? "Mengunduh..." : `Mengunduh ${val}%`;
  };

  const isPhotoPost = Boolean(videoData?.images && videoData.images.length > 0);
  const baseName = videoData ? getBaseFilename(videoData) : "kleitik";

  return (
    <main className="min-h-screen bg-slate-950 text-white flex flex-col items-center p-4 py-10">
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-xl">
        <h1 className="text-3xl font-bold text-center text-white tracking-tight">
          Kleitik
        </h1>
        <p className="text-slate-400 text-center text-sm mt-1.5 mb-6">
          Unduh video HD & foto slide TikTok tanpa watermark.
        </p>

        {/* Form Input + Tombol Tempel */}
        <form
          onSubmit={handleSubmit}
          className="flex flex-col sm:flex-row gap-3"
        >
          <div className="relative flex-1 flex items-center">
            <input
              type="text"
              placeholder="Tempel link video/foto TikTok di sini..."
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              required
              className="w-full pl-4 pr-20 py-3 rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400"
            />
            {url ? (
              <button
                type="button"
                onClick={() => setUrl("")}
                className="absolute right-2 px-3 py-1.5 rounded-md bg-slate-700 hover:bg-slate-600 text-xs font-medium text-slate-200 transition cursor-pointer"
              >
                Hapus
              </button>
            ) : (
              <button
                type="button"
                onClick={handlePaste}
                className="absolute right-2 px-3 py-1.5 rounded-md bg-slate-700 hover:bg-slate-600 text-xs font-medium text-cyan-300 transition cursor-pointer"
              >
                Tempel
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="px-6 py-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold transition disabled:opacity-50 cursor-pointer"
          >
            {loading ? "Memproses..." : "Proses"}
          </button>
        </form>

        {error && (
          <div className="mt-4 p-3 rounded-lg bg-red-500/10 border border-red-500/50 text-red-400 text-sm text-center">
            {error}
          </div>
        )}

        {/* Hasil Konten + Preview */}
        {videoData && (
          <div className="mt-6 p-4 rounded-xl bg-slate-800/50 border border-slate-700 space-y-4">
            <div>
              <p className="font-semibold text-sm line-clamp-2">
                {videoData.title || "Konten TikTok"}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                {videoData.author} (@{videoData.username})
              </p>
            </div>

            {isPhotoPost ? (
              /* Mode Foto Slide */
              <div className="space-y-4">
                {videoData.music && (
                  <div className="bg-slate-900 border border-slate-700 rounded-lg p-3">
                    <p className="text-xs text-slate-400 mb-2">Preview Audio</p>
                    <audio
                      controls
                      src={videoData.music}
                      className="w-full h-9"
                    />
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadAllImages}
                    disabled={downloadingAll}
                    className="flex-1 py-2.5 px-4 rounded-lg bg-pink-600 hover:bg-pink-500 text-white text-sm font-semibold transition disabled:opacity-50 cursor-pointer"
                  >
                    {downloadingAll
                      ? "Mengunduh semua foto..."
                      : `Download Semua Foto (${videoData.images!.length})`}
                  </button>
                  {videoData.music && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadWithProgress(
                          "audio",
                          videoData.music!,
                          `${baseName}-audio.mp3`,
                        )
                      }
                      disabled={"audio" in progressMap}
                      className="py-2.5 px-4 rounded-lg border border-slate-600 hover:bg-slate-700 text-slate-200 text-sm transition disabled:opacity-60 cursor-pointer"
                    >
                      {renderProgressLabel("audio", "Download Audio (MP3)")}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {videoData.images!.map((imgUrl, idx) => {
                    const key = `img-${idx}`;
                    return (
                      <div
                        key={idx}
                        className="bg-slate-900 border border-slate-700 rounded-lg overflow-hidden flex flex-col"
                      >
                        <img
                          src={imgUrl}
                          alt={`Slide ${idx + 1}`}
                          className="w-full h-44 object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            downloadWithProgress(
                              key,
                              imgUrl,
                              `${baseName}-foto-${idx + 1}.jpg`,
                            )
                          }
                          disabled={key in progressMap}
                          className="w-full py-2 bg-slate-800 hover:bg-cyan-500 hover:text-slate-950 text-xs font-medium transition disabled:opacity-60 cursor-pointer"
                        >
                          {renderProgressLabel(key, `Download Foto ${idx + 1}`)}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* Mode Video + Preview Langsung */
              <div className="flex flex-col sm:flex-row gap-4 items-start">
                <div className="w-full sm:w-44 shrink-0 rounded-lg overflow-hidden bg-black border border-slate-700">
                  <video
                    controls
                    playsInline
                    poster={videoData.cover}
                    src={videoData.sdVideo}
                    className="w-full max-h-72 object-contain"
                  />
                </div>

                <div className="flex-1 w-full flex flex-col gap-2.5">
                  {videoData.hdVideo && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadWithProgress(
                          "hd",
                          videoData.hdVideo!,
                          `${baseName}-hd.mp4`,
                        )
                      }
                      disabled={"hd" in progressMap}
                      className="relative overflow-hidden w-full py-2.5 px-4 rounded-lg bg-pink-600 hover:bg-pink-500 text-white text-sm font-medium text-center transition disabled:opacity-80 cursor-pointer"
                    >
                      {typeof progressMap["hd"] === "number" && (
                        <span
                          className="absolute inset-y-0 left-0 bg-white/20 transition-all duration-150"
                          style={{ width: `${progressMap["hd"]}%` }}
                        />
                      )}
                      <span className="relative">
                        {renderProgressLabel(
                          "hd",
                          `Download HD ${
                            videoData.hdSize ? `(${videoData.hdSize})` : ""
                          }`,
                        )}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      downloadWithProgress(
                        "sd",
                        videoData.sdVideo,
                        `${baseName}-sd.mp4`,
                      )
                    }
                    disabled={"sd" in progressMap}
                    className="relative overflow-hidden w-full py-2.5 px-4 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-sm font-medium text-center transition disabled:opacity-80 cursor-pointer"
                  >
                    {typeof progressMap["sd"] === "number" && (
                      <span
                        className="absolute inset-y-0 left-0 bg-white/20 transition-all duration-150"
                        style={{ width: `${progressMap["sd"]}%` }}
                      />
                    )}
                    <span className="relative">
                      {renderProgressLabel(
                        "sd",
                        `Download Standar ${
                          videoData.sdSize ? `(${videoData.sdSize})` : ""
                        }`,
                      )}
                    </span>
                  </button>

                  {videoData.music && (
                    <div className="pt-2 border-t border-slate-700 space-y-2">
                      <audio
                        controls
                        src={videoData.music}
                        className="w-full h-9"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          downloadWithProgress(
                            "audio",
                            videoData.music!,
                            `${baseName}-audio.mp3`,
                          )
                        }
                        disabled={"audio" in progressMap}
                        className="w-full py-2 px-4 rounded-lg border border-slate-600 hover:bg-slate-700 text-slate-300 text-sm text-center transition disabled:opacity-60 cursor-pointer"
                      >
                        {renderProgressLabel("audio", "Download Audio (MP3)")}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Riwayat Unduhan Lokal */}
      {history.length > 0 && (
        <section className="w-full max-w-2xl mt-6 bg-slate-900 border border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-200">
              Riwayat Terakhir ({history.length})
            </h2>
            <button
              type="button"
              onClick={clearHistory}
              className="text-xs text-slate-400 hover:text-red-400 transition cursor-pointer"
            >
              Bersihkan Semua
            </button>
          </div>

          <div className="space-y-2">
            {history.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 p-2.5 rounded-lg bg-slate-800/60 border border-slate-800 hover:border-slate-700 transition"
              >
                <img
                  src={item.cover}
                  alt={item.title}
                  className="w-11 h-14 object-cover rounded shrink-0"
                />
                <button
                  type="button"
                  onClick={() => {
                    setUrl(item.sourceUrl);
                    fetchContent(item.sourceUrl);
                  }}
                  className="flex-1 text-left min-w-0 cursor-pointer"
                >
                  <p className="text-sm font-medium text-slate-100 truncate">
                    {item.title}
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {item.author} • {item.isPhoto ? "Foto" : "Video"} •{" "}
                    {item.savedAt}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => removeHistoryItem(item.id)}
                  title="Hapus dari riwayat"
                  className="px-2 py-1 text-xs text-slate-500 hover:text-red-400 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
