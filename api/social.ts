// Vercel Edge Function — Live Social Counters API
// GET /api/social?platform=kick|tiktok|twitter|discord|snapchat|youtube
// Server-side fetch = no CORS issues, fresh numbers every call.
// Vercel caches success responses for 4 minutes (s-maxage).

export const config = {
  runtime: 'edge',
};

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const HANDLES = {
  kick: 'vilon',
  tiktok: 'vl45n',
  twitter: 'vilon45',
  discord: 'PUWKcFUt84',
  snapchat: 'vl45n',
  youtube: 'vilon45',
} as const;

type Platform = keyof typeof HANDLES;

async function fetchJson(url: string, timeoutMs = 9000, extraHeaders: Record<string, string> = {}): Promise<any> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', ...extraHeaders },
      signal: c.signal,
    });
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

async function fetchText(url: string, timeoutMs = 9000, extraHeaders: Record<string, string> = {}): Promise<string> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      headers: { Accept: 'text/html,application/xhtml+xml', 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', ...extraHeaders },
      signal: c.signal,
    });
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
    return await r.text();
  } finally {
    clearTimeout(t);
  }
}

/** "68,337" | "68.3K" | "1.2M" -> 68337 */
function parseCompact(input: unknown): number | null {
  if (typeof input === 'number' && Number.isFinite(input)) return Math.round(input);
  const s = String(input ?? '').replace(/,/g, '').trim();
  const m = s.match(/([\d.]+)\s*([KMB])?/i);
  if (!m) return null;
  let n = parseFloat(m[1]);
  if (!Number.isFinite(n)) return null;
  const u = (m[2] || '').toUpperCase();
  if (u === 'K') n *= 1e3;
  else if (u === 'M') n *= 1e6;
  else if (u === 'B') n *= 1e9;
  const out = Math.round(n);
  return out > 0 ? out : null;
}

async function fetchMarkdown(url: string, timeoutMs = 14000): Promise<string> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), timeoutMs);
  try {
    const r = await fetch(`https://r.jina.ai/${url}`, {
      headers: { Accept: 'text/plain', 'User-Agent': UA, 'X-Return-Format': 'markdown' },
      signal: c.signal,
    });
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
    return await r.text();
  } finally {
    clearTimeout(t);
  }
}

/** "26.7K Followers" من نص الصفحة — أول نتيجة هي رقم الحساب نفسه */
function parseFollowersFromText(text: string): number | null {
  const m = String(text || '').match(/([\d][\d.,]*\s*[KMB]?)\s*\*{0,2}\s*(?:Followers|followers|subscribers|Subscribers)/);
  return m ? parseCompact(m[1]) : null;
}

async function getYoutube(): Promise<{ count: number; source: string }> {
  const html = (await fetchText(`https://www.youtube.com/@${HANDLES.youtube}`)).replace(/&quot;/g, '"').replace(/\\u0026/g, '&');
  const candidates = [
    html.match(/\"subscriberCountText\"\s*:\s*\{\s*\"simpleText\"\s*:\s*\"([^\"]+)/i)?.[1],
    html.match(/\"subscriberCountText\"\s*:\s*\"([^\"]+)/i)?.[1],
  ];
  for (const value of candidates) {
    const count = parseCompact(value?.replace(/\s+subscribers?.*$/i, ''));
    if (count) return { count, source: 'youtube_channel' };
  }
  const text = await fetchMarkdown(`https://www.youtube.com/@${HANDLES.youtube}`);
  const count = parseFollowersFromText(text);
  if (count) return { count, source: 'youtube_reader' };
  throw new Error('youtube: public subscriber count unavailable');
}

async function getKick(): Promise<{ count: number; source: string }> {
  const d = await fetchJson(`https://kick.com/api/v2/channels/${HANDLES.kick}`);
  const n = parseCompact(d?.channel?.followers_count ?? d?.followers_count);
  if (!n) throw new Error('kick: empty');
  return { count: n, source: 'kick_v2' };
}

async function getDiscord(): Promise<{ count: number; source: string }> {
  const d = await fetchJson(`https://discord.com/api/v9/invites/${HANDLES.discord}?with_counts=true`);
  const n = parseCompact(d?.approximate_member_count);
  if (!n) throw new Error('discord: empty');
  return { count: n, source: 'discord_invite' };
}

async function getSnapchat(): Promise<{ count: number; source: string }> {
  // 1) JSON-LD الرسمي — interactionStatistic / subscriberCount
  try {
    const html = await fetchText(`https://www.snapchat.com/add/${HANDLES.snapchat}`);
    const ld = html.match(/"subscriberCount"\s*:\s*"?([\d.]+[KMB]?)"?/i)?.[1]
      || html.match(/"userInteractionCount"\s*:\s*"?([\d.]+[KMB]?)"?/i)?.[1];
    const n = ld ? parseCompact(ld) : null;
    if (n) return { count: n, source: 'json_ld' };
  } catch {}
  // 2) نص الصفحة عبر قارئ
  try {
    const txt = await fetchMarkdown(`https://www.snapchat.com/@${HANDLES.snapchat}`);
    const n = parseFollowersFromText(txt);
    if (n) return { count: n, source: 'reader' };
  } catch {}
  throw new Error('snapchat: no public counter');
}

async function getTikTok(): Promise<{ count: number; source: string }> {
  // 1) TikMatrix — open JSON, exact count
  try {
    const d = await fetchJson(`https://user.tikmatrix.com/api/user?username=${HANDLES.tiktok}`);
    const n = parseCompact(d?.stats?.Followers);
    if (n) return { count: n, source: 'tikmatrix' };
  } catch {}
  // 2) Countik
  try {
    const d = await fetchJson(`https://countik.com/api/tiktok/@${HANDLES.tiktok}`);
    const n = parseCompact(d?.followerCount ?? d?.followers ?? d?.follower_count);
    if (n) return { count: n, source: 'countik' };
  } catch {}
  // 3) نص صفحة البروفايل
  try {
    const txt = await fetchMarkdown(`https://www.tiktok.com/@${HANDLES.tiktok}`);
    const n = parseFollowersFromText(txt);
    if (n) return { count: n, source: 'reader' };
  } catch {}
  throw new Error('tiktok: all sources failed');
}

async function getTwitter(): Promise<{ count: number; source: string }> {
  // 1) FixTweet — exact followers
  try {
    const d = await fetchJson(`https://api.fxtwitter.com/${HANDLES.twitter}`);
    const n = parseCompact(d?.user?.followers);
    if (n) return { count: n, source: 'fxtwitter' };
  } catch {}
  // 2) X syndication endpoint
  try {
    const d = await fetchJson(
      `https://cdn.syndication.twimg.com/widgets/followbutton/info.json?screen_names=${HANDLES.twitter}`
    );
    const n = parseCompact(Array.isArray(d) ? d[0]?.followers_count : d?.followers_count);
    if (n) return { count: n, source: 'syndication' };
  } catch {}
  throw new Error('twitter: all sources failed');
}

export default async function handler(request: Request) {
  const { searchParams } = new URL(request.url);
  const platform = (searchParams.get('platform') || '').toLowerCase() as Platform;

  if (!platform || !(platform in HANDLES)) {
    return new Response(JSON.stringify({ error: 'Use ?platform=kick|tiktok|twitter|discord|snapchat|youtube' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const loaders: Record<Platform, () => Promise<{ count: number; source: string }>> = {
      kick: getKick,
      tiktok: getTikTok,
      twitter: getTwitter,
      discord: getDiscord,
      snapchat: getSnapchat,
      youtube: getYoutube,
    };
    const { count, source } = await loaders[platform]();
    return new Response(JSON.stringify({ platform, count, source, updatedAt: new Date().toISOString() }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 's-maxage=240, stale-while-revalidate=600',
      },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ platform, count: null, error: err?.message || 'failed' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 's-maxage=60' },
    });
  }
}
