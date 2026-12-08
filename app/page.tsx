"use client";

import { useState, useEffect, useRef, FormEvent, MouseEvent } from "react";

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
  username: string;
  cover: string;
  isPhoto: boolean;
}

const HISTORY_KEY = "kleitik_history";
const MAX_HISTORY = 8;

function formatTime(seconds: number): string {
  if (!seconds || !Number.isFinite(seconds)) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function extractTikTokUrl(raw: string): string {
  const match = raw.match(/https?:\/\/[^\s]*tiktok\.com[^\s]*/i);
  return match ? match[0] : raw.trim();
}

export default function Home() {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [downloadingAll, setDownloadingAll] = useState(false);
  const [error, setError] = useState("");
  const [videoData, setVideoData] = useState<VideoData | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, number | null>>(
    {},
  );
  const hasHandledShareRef = useRef(false);
  const [clipboardUrl, setClipboardUrl] = useState<string | null>(null);
  const lastSeenClipboardRef = useRef("");

  // State player video
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const [videoTime, setVideoTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);

  // State player audio
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [audioTime, setAudioTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(HISTORY_KEY);
      if (saved) setHistory(JSON.parse(saved));
    } catch {
      // Abaikan jika storage tidak tersedia
    }
  }, []);

  useEffect(() => {
    // 1. Daftarkan Service Worker minimal untuk instalasi WebAPK Android
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Abaikan jika registrasi gagal di mode incognito/browser lama
      });
    }

    // 2. Tangkap parameter kiriman dari menu Share Android
    if (hasHandledShareRef.current) return;

    const params = new URLSearchParams(window.location.search);
    const sharedPayload = [
      params.get("url"),
      params.get("text"),
      params.get("title"),
    ]
      .filter(Boolean)
      .join(" ");

    if (!sharedPayload) return;

    const sharedUrl = extractTikTokUrl(sharedPayload);
    if (sharedUrl && sharedUrl.includes("tiktok.com")) {
      hasHandledShareRef.current = true;
      setUrl(sharedUrl);
      fetchContent(sharedUrl);
    }

    // Bersihkan query string agar refresh halaman tidak memproses ulang tautan lama
    window.history.replaceState({}, "", "/");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const checkClipboard = async () => {
      if (document.visibilityState !== "visible") return;
      if (!navigator.clipboard?.readText) return;

      // Pastikan izin clipboard sudah diberikan agar tidak memicu prompt tiba-tiba
      let isGranted = false;
      try {
        if ("permissions" in navigator) {
          const status = await navigator.permissions.query({
            name: "clipboard-read" as PermissionName,
          });
          isGranted = status.state === "granted";
        }
      } catch {
        // Safari/Firefox tidak mendukung query clipboard-read; lewatkan diam-diam
        return;
      }

      if (!isGranted) return;

      try {
        const text = await navigator.clipboard.readText();
        if (!text) return;

        const detected = extractTikTokUrl(text);
        if (
          detected &&
          detected.includes("tiktok.com") &&
          detected !== lastSeenClipboardRef.current
        ) {
          setClipboardUrl(detected);
        }
      } catch {
        // Abaikan diam-diam jika clipboard sedang tidak bisa dibaca
      }
    };

    // Jalankan sekali saat halaman dibuka (beri jeda singkat agar Share Target jalan duluan)
    const initialTimer = window.setTimeout(checkClipboard, 250);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        checkClipboard();
      }
    };

    window.addEventListener("focus", checkClipboard);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearTimeout(initialTimer);
      window.removeEventListener("focus", checkClipboard);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const resetMediaState = () => {
    setIsVideoPlaying(false);
    setVideoTime(0);
    setVideoDuration(0);
    setIsAudioPlaying(false);
    setAudioTime(0);
    setAudioDuration(0);
  };

  const saveToHistory = (data: VideoData) => {
    const newItem: HistoryItem = {
      id: data.id,
      sourceUrl: data.sourceUrl,
      title: data.title || "Konten TikTok",
      username: data.username || data.author || "tiktok",
      cover: data.cover,
      isPhoto: Boolean(data.images && data.images.length > 0),
    };

    setHistory((prev) => {
      const filtered = prev.filter((item) => item.id !== newItem.id);
      const updated = [newItem, ...filtered].slice(0, MAX_HISTORY);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
      } catch {
        // Abaikan jika quota penuh
      }
      return updated;
    });
  };

  const clearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch {
      // Abaikan
    }
  };

  const removeHistoryItem = (id: string) => {
    setHistory((prev) => {
      const updated = prev.filter((item) => item.id !== id);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
      } catch {
        // Abaikan
      }
      return updated;
    });
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrl(extractTikTokUrl(text));
        setError("");
      }
    } catch {
      setError("Izin clipboard ditolak. Tempel manual tautan di kolom input.");
    }
  };

  const fetchContent = async (rawUrl: string) => {
    const cleanUrl = extractTikTokUrl(rawUrl);
    if (!cleanUrl) return;

    lastSeenClipboardRef.current = cleanUrl;
    setClipboardUrl(null);

    setLoading(true);
    setError("");
    setVideoData(null);
    resetMediaState();

    try {
      const res = await fetch("/api/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: cleanUrl }),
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
    await fetchContent(url);
  };

  const getBaseFilename = (data: VideoData) => {
    const cleanUser = (data.username || "user")
      .replace(/^@/, "")
      .replace(/[^a-zA-Z0-9._-]/g, "");
    const cleanId = (data.id || Date.now().toString()).slice(-10);
    return `kleitik-@${cleanUser}-${cleanId}`;
  };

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
          chunks.push(new Uint8Array(value));
          received += value.length;

          if (contentLength > 0) {
            const percent = Math.min(
              99,
              Math.round((received / contentLength) * 100),
            );
            setProgressMap((prev) => ({ ...prev, [key]: percent }));
          } else {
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

  // Kontrol Video Player
  const toggleVideoPlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
        setIsAudioPlaying(false);
      }
      v.play();
      setIsVideoPlaying(true);
    } else {
      v.pause();
      setIsVideoPlaying(false);
    }
  };

  const seekVideo = (e: MouseEvent<HTMLDivElement>) => {
    const v = videoRef.current;
    if (!v || !videoDuration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(
      0,
      Math.min(1, (e.clientX - rect.left) / rect.width),
    );
    v.currentTime = ratio * videoDuration;
    setVideoTime(v.currentTime);
  };

  // Kontrol Audio Player
  const toggleAudioPlay = () => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) {
      if (videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
        setIsVideoPlaying(false);
      }
      a.play();
      setIsAudioPlaying(true);
    } else {
      a.pause();
      setIsAudioPlaying(false);
    }
  };

  const seekAudio = (e: MouseEvent<HTMLDivElement>) => {
    const a = audioRef.current;
    if (!a || !audioDuration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(
      0,
      Math.min(1, (e.clientX - rect.left) / rect.width),
    );
    a.currentTime = ratio * audioDuration;
    setAudioTime(a.currentTime);
  };

  const isPhotoPost = Boolean(videoData?.images && videoData.images.length > 0);
  const baseName = videoData ? getBaseFilename(videoData) : "kleitik";
  const videoPercent = videoDuration ? (videoTime / videoDuration) * 100 : 0;
  const audioPercent = audioDuration ? (audioTime / audioDuration) * 100 : 0;

  return (
    <div className="min-h-dvh w-full flex flex-col items-center px-4 sm:px-6 pb-14">
      <div className="w-full max-w-[680px] flex flex-col">
        {/* 1. Ultra-Minimal Header */}
        <header className="pt-8 pb-6 sm:pt-16 sm:pb-8">
          <button
            type="button"
            onClick={() => {
              setUrl("");
              setVideoData(null);
              setError("");
              resetMediaState();
            }}
            className="inline-block text-[18px] leading-6 font-semibold tracking-[-0.4px] text-on-surface focus-visible:outline focus-visible:outline-1 focus-visible:outline-on-surface rounded-sm cursor-pointer"
          >
            kleitik
          </button>
        </header>

        <main className="flex flex-col gap-9 sm:gap-12">
          {/* 2. Focused Input Area */}
          <section
            aria-labelledby="main-heading"
            className="flex flex-col gap-4"
          >
            <h1
              id="main-heading"
              className="text-[22px] leading-[28px] sm:text-[28px] sm:leading-[34px] font-medium tracking-[-0.5px] text-on-surface text-balance"
            >
              Unduh video &amp; foto TikTok tanpa watermark.
            </h1>

            <form
              onSubmit={handleSubmit}
              className="flex flex-col sm:flex-row sm:items-center bg-surface-elevated border border-hairline rounded-[6px] focus-within:border-on-surface transition-colors duration-150 p-1.5 sm:p-1 sm:pl-4 gap-1.5 sm:gap-2"
            >
              <label htmlFor="tiktok-url-input" className="sr-only">
                Tautan TikTok
              </label>

              <div className="flex items-center gap-1.5 flex-1 min-w-0 pl-2.5 sm:pl-0">
                <input
                  id="tiktok-url-input"
                  type="text"
                  inputMode="url"
                  autoComplete="off"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="Tempel tautan TikTok..."
                  required
                  className="w-full min-w-0 bg-transparent text-on-surface placeholder:text-on-surface-muted text-[14px] leading-5 py-2 sm:py-0 border-0 focus:ring-0 focus:outline-none"
                />

                {url ? (
                  <button
                    type="button"
                    onClick={() => {
                      setUrl("");
                      setError("");
                    }}
                    className="shrink-0 bg-transparent text-on-surface-muted text-[12px] font-medium px-2.5 py-1.5 rounded-[4px] hover:text-on-surface hover:bg-surface-hover transition-colors cursor-pointer"
                  >
                    Hapus
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handlePaste}
                    className="shrink-0 bg-transparent text-on-surface-muted text-[12px] font-medium px-2.5 py-1.5 rounded-[4px] hover:text-on-surface hover:bg-surface-hover transition-colors cursor-pointer"
                  >
                    Tempel
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center bg-primary text-on-primary text-[14px] font-medium px-4 py-2.5 sm:py-2 rounded-[4px] border border-primary hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
              >
                {loading ? "Memproses..." : "Ambil"}
              </button>
            </form>

            {clipboardUrl && (
              <div className="flex items-center justify-between gap-3 bg-surface-elevated border border-hairline rounded-[6px] px-3.5 py-2.5">
                <div className="flex flex-col min-w-0">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-on-surface-muted">
                    Tautan terdeteksi di clipboard
                  </span>
                  <span className="text-[12px] font-mono text-on-surface truncate">
                    {clipboardUrl}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const target = clipboardUrl;
                      lastSeenClipboardRef.current = target;
                      setClipboardUrl(null);
                      setUrl(target);
                      fetchContent(target);
                    }}
                    className="bg-primary text-on-primary text-[12px] font-medium px-3 py-1.5 rounded-[4px] hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    Ambil
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      lastSeenClipboardRef.current = clipboardUrl;
                      setClipboardUrl(null);
                    }}
                    aria-label="Abaikan tautan clipboard"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-[4px] text-on-surface-muted hover:text-on-surface hover:bg-surface-hover transition-colors cursor-pointer"
                  >
                    <CloseIcon />
                  </button>
                </div>
              </div>
            )}

            {error && (
              <p
                role="alert"
                className="text-[13px] leading-[18px] text-on-surface bg-surface-elevated border border-hairline rounded-[6px] px-4 py-3"
              >
                {error}
              </p>
            )}
          </section>

          {/* 3. Clean Result Area */}
          {videoData && (
            <section
              aria-label="Hasil tautan"
              className="bg-surface-elevated border border-hairline rounded-[8px] p-4 sm:p-6"
            >
              {isPhotoPost ? (
                /* Mode Slideshow Foto */
                <div className="flex flex-col gap-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-col gap-1 min-w-0">
                      <h2 className="text-[15px] sm:text-[16px] leading-[22px] font-medium tracking-[-0.2px] text-on-surface line-clamp-2">
                        {videoData.title || "Slideshow TikTok"}
                      </h2>
                      <p className="text-[13px] text-on-surface-muted">
                        @{videoData.username}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[12px] text-on-surface-muted border border-hairline bg-surface px-2 py-0.5 rounded-[4px]">
                      {videoData.images!.length} foto
                    </span>
                  </div>

                  {/* Aksi Batch + Audio Row */}
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadAllImages}
                      disabled={downloadingAll}
                      className="w-full inline-flex items-center justify-between bg-primary text-on-primary text-[14px] font-medium px-4 py-3 rounded-[6px] border border-primary hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
                    >
                      <span>
                        {downloadingAll
                          ? "Mengunduh semua foto..."
                          : "Download Semua Foto"}
                      </span>
                      <span className="font-mono text-[12px] tabular-nums opacity-80">
                        {videoData.images!.length} file
                      </span>
                    </button>

                    {videoData.music && (
                      <div className="flex items-center gap-3 bg-surface border border-hairline rounded-[6px] px-3 py-2">
                        <audio
                          ref={audioRef}
                          src={videoData.music}
                          onLoadedMetadata={(e) =>
                            setAudioDuration(e.currentTarget.duration)
                          }
                          onTimeUpdate={(e) =>
                            setAudioTime(e.currentTarget.currentTime)
                          }
                          onEnded={() => setIsAudioPlaying(false)}
                        />
                        <button
                          type="button"
                          onClick={toggleAudioPlay}
                          aria-label={
                            isAudioPlaying ? "Jeda audio" : "Putar audio"
                          }
                          className="inline-flex items-center justify-center w-7 h-7 rounded-[4px] text-on-surface-muted hover:text-on-surface hover:bg-surface-hover transition-colors cursor-pointer"
                        >
                          {isAudioPlaying ? <PauseIcon /> : <PlayIcon />}
                        </button>

                        <div className="flex-1 flex items-center gap-2.5 min-w-0">
                          <div
                            onClick={seekAudio}
                            className="flex-1 py-2 cursor-pointer"
                          >
                            <div className="h-0.5 bg-hairline rounded-full overflow-hidden">
                              <div
                                className="h-full bg-on-surface-muted transition-[width] duration-100"
                                style={{ width: `${audioPercent}%` }}
                              />
                            </div>
                          </div>
                          <span className="font-mono text-[12px] text-on-surface-muted tabular-nums shrink-0">
                            {formatTime(
                              isAudioPlaying ? audioTime : audioDuration,
                            )}
                          </span>
                        </div>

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
                          className="shrink-0 bg-surface-elevated text-on-surface font-mono text-[12px] px-2.5 py-1 rounded-[4px] border border-hairline hover:bg-surface-hover disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          {"audio" in progressMap
                            ? progressMap["audio"] === null
                              ? "..."
                              : `${progressMap["audio"]}%`
                            : "MP3"}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Grid Foto (2 kolom di HP, 3 kolom di Desktop) */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                    {videoData.images!.map((imgUrl, idx) => {
                      const key = `img-${idx}`;
                      const pct = progressMap[key];
                      const isDownloading = key in progressMap;

                      return (
                        <div
                          key={idx}
                          className="bg-surface border border-hairline rounded-[6px] overflow-hidden flex flex-col"
                        >
                          <div className="relative aspect-[3/4] bg-surface">
                            <img
                              src={imgUrl}
                              alt={`Foto slide ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute top-2 left-2 font-mono text-[11px] bg-surface/85 text-on-surface border border-hairline px-1.5 py-0.5 rounded-[4px] tabular-nums">
                              {String(idx + 1).padStart(2, "0")}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              downloadWithProgress(
                                key,
                                imgUrl,
                                `${baseName}-foto-${idx + 1}.jpg`,
                              )
                            }
                            disabled={isDownloading}
                            className="relative overflow-hidden w-full py-2 px-2 border-t border-hairline text-[12px] font-medium text-on-surface hover:bg-surface-hover disabled:opacity-70 transition-colors cursor-pointer"
                          >
                            {typeof pct === "number" && (
                              <span
                                className="absolute left-0 bottom-0 h-0.5 bg-on-surface opacity-60 transition-[width] duration-100"
                                style={{ width: `${pct}%` }}
                              />
                            )}
                            <span className="relative tabular-nums">
                              {isDownloading
                                ? pct === null
                                  ? "Mengunduh..."
                                  : `${pct}%`
                                : "Unduh"}
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                /* Mode Video (Stitch Layout) */
                <div className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-5 sm:gap-6 items-stretch">
                  {/* Left: 9:16 Video Preview */}
                  <div className="flex flex-col gap-2 w-full max-w-[210px] mx-auto sm:max-w-none sm:w-[180px]">
                    <div
                      onClick={toggleVideoPlay}
                      className="relative w-full aspect-[9/16] rounded-[6px] overflow-hidden bg-surface border border-hairline cursor-pointer"
                    >
                      <video
                        ref={videoRef}
                        src={videoData.sdVideo}
                        poster={videoData.cover}
                        playsInline
                        preload="metadata"
                        onLoadedMetadata={(e) =>
                          setVideoDuration(e.currentTarget.duration)
                        }
                        onTimeUpdate={(e) =>
                          setVideoTime(e.currentTarget.currentTime)
                        }
                        onEnded={() => setIsVideoPlaying(false)}
                        className="w-full h-full object-cover"
                      />
                    </div>

                    {/* Minimal monochrome playback bar */}
                    <div className="flex items-center gap-2 px-0.5">
                      <button
                        type="button"
                        onClick={toggleVideoPlay}
                        aria-label={
                          isVideoPlaying
                            ? "Jeda pratinjau video"
                            : "Putar pratinjau video"
                        }
                        className="inline-flex items-center justify-center w-7 h-7 rounded-[4px] text-on-surface-muted hover:text-on-surface hover:bg-surface-hover transition-colors cursor-pointer"
                      >
                        {isVideoPlaying ? <PauseIcon /> : <PlayIcon />}
                      </button>

                      <div
                        onClick={seekVideo}
                        className="flex-1 py-2 cursor-pointer"
                      >
                        <div className="h-0.5 bg-hairline rounded-full overflow-hidden">
                          <div
                            className="h-full bg-on-surface transition-[width] duration-100"
                            style={{ width: `${videoPercent}%` }}
                          />
                        </div>
                      </div>

                      <span className="font-mono text-[12px] text-on-surface-muted tabular-nums shrink-0">
                        {formatTime(isVideoPlaying ? videoTime : videoDuration)}
                      </span>
                    </div>
                  </div>

                  {/* Right: Metadata, Download Actions, Filename */}
                  <div className="flex flex-col justify-between gap-5 sm:gap-6 min-w-0">
                    <div className="flex flex-col gap-1">
                      <h2 className="text-[15px] sm:text-[16px] leading-[22px] font-medium tracking-[-0.2px] text-on-surface line-clamp-2 text-pretty">
                        {videoData.title || "Video TikTok"}
                      </h2>
                      <p className="text-[13px] leading-[18px] text-on-surface-muted">
                        @{videoData.username}
                      </p>
                    </div>

                    {/* Vertical stack of download actions */}
                    <div className="flex flex-col gap-2">
                      {/* 1. Primary solid white button (HD) */}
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
                          className="relative overflow-hidden w-full inline-flex items-center justify-between gap-3 bg-primary text-on-primary text-[14px] font-medium px-4 py-3 rounded-[6px] border border-primary hover:opacity-90 disabled:opacity-90 transition-opacity cursor-pointer"
                        >
                          {typeof progressMap["hd"] === "number" && (
                            <span
                              className="absolute left-0 bottom-0 h-0.5 bg-on-primary opacity-45 transition-[width] duration-100"
                              style={{ width: `${progressMap["hd"]}%` }}
                            />
                          )}
                          <span className="relative z-10">Download HD</span>
                          <span className="relative z-10 font-mono text-[12px] tabular-nums opacity-80">
                            {"hd" in progressMap
                              ? progressMap["hd"] === null
                                ? "Mengunduh..."
                                : `${progressMap["hd"]}%${
                                    videoData.hdSize
                                      ? ` • ${videoData.hdSize}`
                                      : ""
                                  }`
                              : videoData.hdSize || "No Watermark"}
                          </span>
                        </button>
                      )}

                      {/* 2. Secondary dark bordered button (SD) */}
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
                        className="relative overflow-hidden w-full inline-flex items-center justify-between gap-3 bg-surface text-on-surface text-[14px] font-medium px-4 py-3 rounded-[6px] border border-hairline hover:bg-surface-hover disabled:opacity-80 transition-colors cursor-pointer"
                      >
                        {typeof progressMap["sd"] === "number" && (
                          <span
                            className="absolute left-0 bottom-0 h-0.5 bg-on-surface opacity-50 transition-[width] duration-100"
                            style={{ width: `${progressMap["sd"]}%` }}
                          />
                        )}
                        <span className="relative z-10">Download Standar</span>
                        <span className="relative z-10 font-mono text-[12px] text-on-surface-muted tabular-nums">
                          {"sd" in progressMap
                            ? progressMap["sd"] === null
                              ? "Mengunduh..."
                              : `${progressMap["sd"]}%${
                                  videoData.sdSize
                                    ? ` • ${videoData.sdSize}`
                                    : ""
                                }`
                            : videoData.sdSize || "MP4"}
                        </span>
                      </button>

                      {/* 3. Minimal dark audio preview row */}
                      {videoData.music && (
                        <div className="flex items-center gap-3 bg-surface border border-hairline rounded-[6px] px-3 py-2">
                          <audio
                            ref={audioRef}
                            src={videoData.music}
                            onLoadedMetadata={(e) =>
                              setAudioDuration(e.currentTarget.duration)
                            }
                            onTimeUpdate={(e) =>
                              setAudioTime(e.currentTarget.currentTime)
                            }
                            onEnded={() => setIsAudioPlaying(false)}
                          />
                          <button
                            type="button"
                            onClick={toggleAudioPlay}
                            aria-label={
                              isAudioPlaying ? "Jeda audio" : "Putar audio"
                            }
                            className="inline-flex items-center justify-center w-7 h-7 rounded-[4px] text-on-surface-muted hover:text-on-surface hover:bg-surface-hover transition-colors cursor-pointer"
                          >
                            {isAudioPlaying ? <PauseIcon /> : <PlayIcon />}
                          </button>

                          <div className="flex-1 flex items-center gap-2.5 min-w-0">
                            <div
                              onClick={seekAudio}
                              className="flex-1 py-2 cursor-pointer"
                            >
                              <div className="h-0.5 bg-hairline rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-on-surface-muted transition-[width] duration-100"
                                  style={{ width: `${audioPercent}%` }}
                                />
                              </div>
                            </div>
                            <span className="font-mono text-[12px] text-on-surface-muted tabular-nums shrink-0">
                              {formatTime(
                                isAudioPlaying ? audioTime : audioDuration,
                              )}
                            </span>
                          </div>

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
                            className="shrink-0 bg-surface-elevated text-on-surface font-mono text-[12px] px-2.5 py-1 rounded-[4px] border border-hairline hover:bg-surface-hover disabled:opacity-60 transition-colors cursor-pointer"
                          >
                            {"audio" in progressMap
                              ? progressMap["audio"] === null
                                ? "..."
                                : `${progressMap["audio"]}%`
                              : "MP3"}
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Subtle filename preview */}
                    <p className="font-mono text-[12px] leading-4 text-on-surface-muted truncate">
                      {baseName}-hd.mp4
                    </p>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* 4. Discreet History List */}
          <section
            aria-labelledby="history-heading"
            className="flex flex-col gap-3"
          >
            <div className="flex items-center justify-between">
              <h2
                id="history-heading"
                className="text-[14px] font-medium text-on-surface-muted"
              >
                Riwayat
              </h2>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={clearHistory}
                  className="bg-transparent text-on-surface-muted text-[12px] font-medium px-2 py-1 rounded-[4px] hover:text-on-surface hover:bg-surface-hover transition-colors cursor-pointer"
                >
                  Bersihkan
                </button>
              )}
            </div>

            {history.length > 0 ? (
              <ul className="divide-y divide-hairline border-t border-b border-hairline">
                {history.map((item) => (
                  <li
                    key={item.id}
                    className="group flex items-center justify-between gap-3 py-3 hover:bg-surface-hover px-2 -mx-2 rounded-[6px] transition-colors duration-150"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setUrl(item.sourceUrl);
                        fetchContent(item.sourceUrl);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <img
                        src={item.cover}
                        alt={item.title}
                        className="w-8 h-10 object-cover rounded-[4px] shrink-0 border border-hairline bg-surface-elevated"
                      />
                      <div className="flex flex-col min-w-0">
                        <span className="text-[14px] leading-5 text-on-surface truncate">
                          {item.title}
                        </span>
                        <span className="text-[13px] leading-[18px] text-on-surface-muted truncate">
                          @{item.username} ·{" "}
                          {item.isPhoto ? "Slideshow" : "Video"}
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => removeHistoryItem(item.id)}
                      aria-label="Hapus riwayat"
                      className="shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-[4px] text-on-surface-muted opacity-100 sm:opacity-0 sm:group-hover:opacity-100 hover:text-on-surface focus-visible:opacity-100 transition-opacity cursor-pointer"
                    >
                      <CloseIcon />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] leading-[18px] text-on-surface-muted py-4 border-t border-b border-hairline">
                Belum ada riwayat unduhan.
              </p>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}

function PlayIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M8 5.14v13.72a1 1 0 0 0 1.53.85l10.6-6.86a1 1 0 0 0 0-1.7L9.53 4.29A1 1 0 0 0 8 5.14Z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="5" width="4" height="14" rx="1" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}