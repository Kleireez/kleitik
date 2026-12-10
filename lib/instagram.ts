export interface NormalizedMedia {
  id: string;
  sourceUrl: string;
  platform: "tiktok" | "instagram";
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

const RESERVED_PATHS = new Set([
  "p",
  "reel",
  "reels",
  "tv",
  "stories",
  "s",
  "explore",
  "accounts",
  "direct",
  "about",
  "developer",
]);

function extractShortcode(url: string): string | null {
  const match = url.match(
    /instagram\.com\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i,
  );
  return match ? match[1] : null;
}

function extractStoryInfo(
  url: string,
): { username: string; storyId?: string } | null {
  const match = url.match(
    /instagram\.com\/stories\/([A-Za-z0-9._]+)(?:\/(\d+))?/i,
  );
  if (!match || match[1].toLowerCase() === "highlights") return null;
  return { username: match[1], storyId: match[2] };
}

function extractProfileUsername(url: string): string | null {
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname.split("/").filter(Boolean);
    if (segments.length !== 1) return null;
    const candidate = segments[0];
    if (RESERVED_PATHS.has(candidate.toLowerCase())) return null;
    if (!/^[A-Za-z0-9._]+$/.test(candidate)) return null;
    return candidate;
  } catch {
    return null;
  }
}

function extractErrorMessage(raw: unknown, fallback: string): string {
  if (!raw || typeof raw !== "object") return fallback;
  const obj = raw as Record<string, unknown>;

  const nestedError =
    obj.error && typeof obj.error === "object"
      ? (obj.error as Record<string, unknown>)
      : null;

  const code =
    (typeof nestedError?.code === "string" && nestedError.code) ||
    (typeof obj.code === "string" && obj.code) ||
    (typeof obj.error === "string" ? obj.error : "");

  if (code === "not_found") {
    return "Konten tidak ditemukan, sudah dihapus, atau berasal dari akun privat.";
  }
  if (code === "restricted") {
    return "Konten dibatasi usia atau wilayah oleh Instagram sehingga tidak bisa diambil.";
  }

  if (typeof nestedError?.message === "string" && nestedError.message) {
    return nestedError.message;
  }
  if (typeof obj.message === "string" && obj.message) {
    return obj.message;
  }
  if (typeof obj.error === "string" && obj.error) {
    return obj.error;
  }

  return fallback;
}

function getApiwrenBaseUrl(endpoint: string): string {
  const clean = endpoint.split("?")[0].replace(/\/+$/, "");
  return clean.replace(/\/reel$/i, "");
}

// ---------------------------------------------------------------------------
// 1. Reels, Post Foto, & Carousel (apiwren /reel)
// ---------------------------------------------------------------------------
async function fetchPostOrReel(
  sourceUrl: string,
  apiKey: string,
  apiHost: string,
  endpoint: string,
): Promise<NormalizedMedia> {
  const cleanEndpoint = endpoint.split("?")[0];
  const requestUrl = `${cleanEndpoint}?url=${encodeURIComponent(sourceUrl)}`;

  const res = await fetch(requestUrl, {
    method: "GET",
    headers: {
      "x-rapidapi-key": apiKey,
      "x-rapidapi-host": apiHost,
    },
    cache: "no-store",
  });

  const raw = await res.json().catch(() => null);

  if (!res.ok) {
    throw new Error(
      extractErrorMessage(raw, `RapidAPI merespons error (${res.status}).`),
    );
  }

  const data = raw?.data;
  if (!data || raw?.error) {
    throw new Error(
      extractErrorMessage(
        raw,
        "Konten Instagram tidak ditemukan atau akun privat.",
      ),
    );
  }

  const id =
    data.shortcode || extractShortcode(sourceUrl) || Date.now().toString();
  const username = data.author?.username || "instagram";
  const author = data.author?.full_name || username;
  const title = data.caption || `Konten Instagram @${username}`;
  const cover = data.thumbnail_url || data.items?.[0]?.image_url || "";

  // Carousel (multi-slide)
  if (Array.isArray(data.items) && data.items.length > 1) {
    const images: string[] = [];
    let firstVideo: string | null = null;

    for (const item of data.items) {
      if (item?.video_url && !firstVideo) {
        firstVideo = item.video_url;
      }
      if (item?.image_url) {
        images.push(item.image_url);
      }
    }

    if (firstVideo) {
      return {
        id,
        sourceUrl,
        platform: "instagram",
        title,
        author,
        username,
        cover: cover || images[0] || "",
        hdVideo: firstVideo,
        sdVideo: firstVideo,
        hdSize: "MP4",
        sdSize: null,
        images: images.length > 1 ? images : undefined,
      };
    }

    if (images.length > 0) {
      return {
        id,
        sourceUrl,
        platform: "instagram",
        title,
        author,
        username,
        cover: cover || images[0],
        hdVideo: null,
        sdVideo: "",
        hdSize: null,
        sdSize: null,
        images,
      };
    }
  }

  // Video / Reels tunggal
  const videoUrl: string | undefined =
    data.video_url || data.items?.[0]?.video_url;
  if (videoUrl) {
    return {
      id,
      sourceUrl,
      platform: "instagram",
      title,
      author,
      username,
      cover,
      hdVideo: videoUrl,
      sdVideo: videoUrl,
      hdSize: "MP4",
      sdSize: null,
    };
  }

  // Foto tunggal
  if (cover) {
    return {
      id,
      sourceUrl,
      platform: "instagram",
      title,
      author,
      username,
      cover,
      hdVideo: null,
      sdVideo: "",
      hdSize: null,
      sdSize: null,
      images: [cover],
    };
  }

  throw new Error("Media tidak ditemukan dari respons Instagram.");
}

// ---------------------------------------------------------------------------
// 2. Highlights (apiwren /highlights)
// ---------------------------------------------------------------------------
async function fetchHighlight(
  sourceUrl: string,
  apiKey: string,
  apiHost: string,
  baseUrl: string,
): Promise<NormalizedMedia> {
  const requestUrl = `${baseUrl}/highlights?url=${encodeURIComponent(sourceUrl)}`;

  const res = await fetch(requestUrl, {
    method: "GET",
    headers: {
      "x-rapidapi-key": apiKey,
      "x-rapidapi-host": apiHost,
    },
    cache: "no-store",
  });

  const raw = await res.json().catch(() => null);
  if (!res.ok || raw?.error) {
    throw new Error(
      extractErrorMessage(raw, `Gagal mengambil Highlight (${res.status}).`),
    );
  }

  const data = raw?.data ?? raw;
  const items: Record<string, unknown>[] = Array.isArray(data?.items)
    ? data.items
    : Array.isArray(data?.highlights?.[0]?.items)
      ? data.highlights[0].items
      : Array.isArray(data)
        ? data
        : [];

  const images: string[] = [];
  let firstVideo: string | null = null;

  for (const item of items) {
    const vUrl = (typeof item.video_url === "string" && item.video_url) || null;
    const iUrl =
      (typeof item.image_url === "string" && item.image_url) ||
      (typeof item.thumbnail_url === "string" && item.thumbnail_url) ||
      null;

    if (vUrl && !firstVideo) firstVideo = vUrl;
    if (iUrl) images.push(iUrl);
  }

  const username = data?.author?.username || data?.username || "instagram";
  const title =
    data?.title || data?.highlights?.[0]?.title || `Highlight @${username}`;
  const cover = data?.cover_url || data?.thumbnail_url || images[0] || "";
  const id = String(data?.id || data?.highlight_id || Date.now());

  if (firstVideo) {
    return {
      id,
      sourceUrl,
      platform: "instagram",
      title,
      author: data?.author?.full_name || username,
      username,
      cover,
      hdVideo: firstVideo,
      sdVideo: firstVideo,
      hdSize: "MP4",
      sdSize: null,
      images: images.length > 0 ? images : undefined,
    };
  }

  if (images.length > 0) {
    return {
      id,
      sourceUrl,
      platform: "instagram",
      title,
      author: data?.author?.full_name || username,
      username,
      cover: cover || images[0],
      hdVideo: null,
      sdVideo: "",
      hdSize: null,
      sdSize: null,
      images,
    };
  }

  throw new Error("Isi Highlight tidak ditemukan.");
}

// ---------------------------------------------------------------------------
// 3. Foto Profil HD (apiwren /profile-picture)
// ---------------------------------------------------------------------------
async function fetchProfilePicture(
  sourceUrl: string,
  username: string,
  apiKey: string,
  apiHost: string,
  baseUrl: string,
): Promise<NormalizedMedia> {
  const tryFetch = async (paramKey: "username" | "url", value: string) => {
    const res = await fetch(
      `${baseUrl}/profile-picture?${paramKey}=${encodeURIComponent(value)}`,
      {
        method: "GET",
        headers: {
          "x-rapidapi-key": apiKey,
          "x-rapidapi-host": apiHost,
        },
        cache: "no-store",
      },
    );
    const json = await res.json().catch(() => null);
    return { res, json };
  };

  // Coba parameter username dulu; jika ditolak (400/422), otomatis fallback ke url
  let attempt = await tryFetch("username", username);
  if (
    !attempt.res.ok &&
    (attempt.res.status === 400 || attempt.res.status === 422)
  ) {
    attempt = await tryFetch("url", sourceUrl);
  }

  const { res, json: raw } = attempt;
  if (!res.ok || raw?.error) {
    throw new Error(
      extractErrorMessage(
        raw,
        `Gagal mengambil foto profil @${username} (${res.status}).`,
      ),
    );
  }

  const data = raw?.data ?? raw;
  const imageUrl: string =
    data?.profile_pic_url_hd ||
    data?.profile_pic_url ||
    data?.image_url ||
    data?.avatar_url ||
    data?.url ||
    "";

  if (!imageUrl) {
    throw new Error(`Foto profil @${username} tidak ditemukan.`);
  }

  const resolvedUser = data?.username || username;
  return {
    id: `pfp-${resolvedUser}`,
    sourceUrl,
    platform: "instagram",
    title: `Foto Profil HD @${resolvedUser}`,
    author: data?.full_name || resolvedUser,
    username: resolvedUser,
    cover: imageUrl,
    hdVideo: null,
    sdVideo: "",
    hdSize: null,
    sdSize: null,
    images: [imageUrl],
  };
}

// ---------------------------------------------------------------------------
// 4. Story 24 Jam (Endpoint RapidAPI Kedua / Hybrid)
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// 4. Story 24 Jam (Endpoint RapidAPI Kedua / Hybrid)
// ---------------------------------------------------------------------------
function pickStoryMedia(item: Record<string, unknown>): {
  video: string | null;
  image: string | null;
  id?: string;
} {
  const videoVersions = item.video_versions as { url?: string }[] | undefined;
  const imageCandidates = (
    item.image_versions2 as { candidates?: { url?: string }[] } | undefined
  )?.candidates;

  const isVideo =
    item.type === "video" ||
    item.media_type === 2 ||
    Boolean(item.video_url) ||
    Boolean(videoVersions?.[0]?.url);

  const video =
    (typeof item.video_url === "string" && item.video_url) ||
    videoVersions?.[0]?.url ||
    (isVideo && typeof item.download_url === "string"
      ? item.download_url
      : null) ||
    (isVideo && typeof item.url === "string" ? item.url : null) ||
    null;

  const image =
    (!video && typeof item.download_url === "string"
      ? item.download_url
      : null) ||
    (typeof item.image_url === "string" && item.image_url) ||
    (typeof item.display_url === "string" && item.display_url) ||
    imageCandidates?.[0]?.url ||
    (!video && typeof item.url === "string" ? item.url : null) ||
    (typeof item.thumbnail_url === "string" && item.thumbnail_url) ||
    null;

  const rawId = item.pk ?? item.id ?? item.story_id;
  return {
    video,
    image,
    id: rawId !== undefined ? String(rawId) : undefined,
  };
}

async function fetchStory(
  sourceUrl: string,
  storyInfo: { username: string; storyId?: string },
  apiKey: string,
): Promise<NormalizedMedia> {
  const storyHost = process.env.RAPIDAPI_IG_STORY_HOST;
  const storyEndpoint = process.env.RAPIDAPI_IG_STORY_ENDPOINT;
  const storyParam = process.env.RAPIDAPI_IG_STORY_PARAM || "url";
  const storyMethod = (
    process.env.RAPIDAPI_IG_STORY_METHOD || "GET"
  ).toUpperCase();

  if (!storyHost || !storyEndpoint) {
    throw new Error(
      "Story Instagram 24 jam belum didukung. Saat ini baru bisa Reels, Post, Carousel, Highlight, dan Foto Profil.",
    );
  }

  const cleanEndpoint = storyEndpoint.split("?")[0];
  const paramValue = storyParam === "username" ? storyInfo.username : sourceUrl;

  const requestUrl =
    storyMethod === "POST"
      ? cleanEndpoint
      : `${cleanEndpoint}?${storyParam}=${encodeURIComponent(paramValue)}`;

  const headers: Record<string, string> = {
    "x-rapidapi-key": apiKey,
    "x-rapidapi-host": storyHost,
  };

  if (storyMethod === "POST") {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(requestUrl, {
    method: storyMethod,
    headers,
    body:
      storyMethod === "POST"
        ? JSON.stringify({ [storyParam]: paramValue })
        : undefined,
    cache: "no-store",
  });

  const raw = await res.json().catch(() => null);
  if (!res.ok || raw?.error || raw?.ok === false) {
    throw new Error(
      extractErrorMessage(
        raw,
        `Gagal mengambil Story @${storyInfo.username} (${res.status}).`,
      ),
    );
  }

  const payload = raw?.data ?? raw?.result ?? raw;
  let items: Record<string, unknown>[] = [];

  if (Array.isArray(payload)) {
    items = payload;
  } else if (Array.isArray(payload?.items)) {
    items = payload.items;
  } else if (Array.isArray(payload?.stories)) {
    items = payload.stories;
  } else if (Array.isArray(payload?.media)) {
    items = payload.media;
  } else if (payload && typeof payload === "object") {
    items = [payload as Record<string, unknown>];
  }

  if (storyInfo.storyId && items.length > 1) {
    const matched = items.find((item) => {
      const candidateId = String(item.pk ?? item.id ?? item.story_id ?? "");
      return candidateId.startsWith(storyInfo.storyId!);
    });
    if (matched) items = [matched];
  }

  const images: string[] = [];
  let firstVideo: string | null = null;

  for (const item of items) {
    const parsed = pickStoryMedia(item);
    if (parsed.video && !firstVideo) firstVideo = parsed.video;
    if (parsed.image) images.push(parsed.image);
  }

  const firstId = items[0]?.id ?? items[0]?.pk ?? items[0]?.story_id;
  const id =
    storyInfo.storyId ||
    (firstId !== undefined ? String(firstId) : `story-${Date.now()}`);
  const caption =
    typeof payload?.caption === "string" && payload.caption.trim()
      ? payload.caption.trim()
      : null;
  const title = caption || `Story Instagram @${storyInfo.username}`;

  if (firstVideo) {
    return {
      id,
      sourceUrl,
      platform: "instagram",
      title,
      author: storyInfo.username,
      username: storyInfo.username,
      cover: images[0] || "",
      hdVideo: firstVideo,
      sdVideo: firstVideo,
      hdSize: "MP4",
      sdSize: null,
      images: images.length > 1 ? images : undefined,
    };
  }

  if (images.length > 0) {
    return {
      id,
      sourceUrl,
      platform: "instagram",
      title,
      author: storyInfo.username,
      username: storyInfo.username,
      cover: images[0],
      hdVideo: null,
      sdVideo: "",
      hdSize: null,
      sdSize: null,
      images,
    };
  }

  throw new Error(
    `Story @${storyInfo.username} tidak ditemukan, sudah kedaluwarsa, atau akun privat.`,
  );
}

// ---------------------------------------------------------------------------
// Entry Point Utama
// ---------------------------------------------------------------------------
export async function fetchInstagramMedia(
  sourceUrl: string,
): Promise<NormalizedMedia> {
  const apiKey = process.env.RAPIDAPI_KEY;
  const apiHost = process.env.RAPIDAPI_HOST;
  const endpoint = process.env.RAPIDAPI_IG_ENDPOINT;

  if (!apiKey || !apiHost || !endpoint) {
    throw new Error(
      "Konfigurasi RapidAPI belum lengkap di .env.local (RAPIDAPI_KEY, RAPIDAPI_HOST, RAPIDAPI_IG_ENDPOINT).",
    );
  }

  const baseUrl = getApiwrenBaseUrl(endpoint);

  // 1. Highlights (wajib dicek sebelum Stories karena path-nya /stories/highlights/)
  if (/instagram\.com\/(?:stories\/highlights|s)\//i.test(sourceUrl)) {
    return fetchHighlight(sourceUrl, apiKey, apiHost, baseUrl);
  }

  // 2. Story 24 jam
  const storyInfo = extractStoryInfo(sourceUrl);
  if (storyInfo) {
    return fetchStory(sourceUrl, storyInfo, apiKey);
  }

  // 3. Reels, Post, Video, & Carousel
  if (extractShortcode(sourceUrl)) {
    return fetchPostOrReel(sourceUrl, apiKey, apiHost, endpoint);
  }

  // 4. Link Profil (ambil Foto Profil HD)
  const profileUsername = extractProfileUsername(sourceUrl);
  if (profileUsername) {
    return fetchProfilePicture(
      sourceUrl,
      profileUsername,
      apiKey,
      apiHost,
      baseUrl,
    );
  }

  throw new Error(
    "Tautan Instagram tidak dikenali. Tempel link Reels, Post, Highlight, Story, atau Profil publik.",
  );
}
