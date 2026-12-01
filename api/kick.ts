// Vercel Edge Function - هذا بروكسي سريع جداً وخاص بموقعك
export const config = {
  runtime: 'edge',
};

/**
 * البروكسي عام على الإنترنت، لذا يُسمح فقط بنطاقات البيانات التي يستهلكها الموقع.
 * بدونه يتحول إلى مفتاح تمرير مجاني لأي عنوان (استهلاك رصيد فيركل + SSRF).
 */
const ALLOWED_HOSTS = new Set([
  'kick.com', // يشمل web.kick.com و files.kick.com عبر فحص النطاق الفرعي
  'api.creators.sa',
  'botrix.live', // أساطير الشات + ساعات مشاهدة الكلان
  'api.fxtwitter.com', // صور المشرفين من إكس
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_RE = /^[a-z0-9_-]{1,50}$/i;

const isAllowed = (raw: string): boolean => {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  return ALLOWED_HOSTS.has(url.hostname) || [...ALLOWED_HOSTS].some(h => url.hostname.endsWith(`.${h}`));
};

async function resolveVodPlayback(vodId: string, channelSlug: string) {
  const playbackRes = await fetch(`https://web.kick.com/api/v1/stream/${vodId}/playback`, {
    method: 'POST',
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      'x-app-platform': 'web',
      'Referer': 'https://kick.com',
      'User-Agent': 'Mozilla/5.0',
    },
    body: JSON.stringify({
      video_player: {
        player: { player_name: 'web', player_version: 'web_1.0.0', player_software: 'IVS Player', player_software_version: '1.31.0' },
        mux_sdk: { sdk_available: false },
        pal_sdk: { sdk_available: false, nonce: '' },
        datazoom_sdk: { sdk_available: false, datazoom_sdk_version: '', om_sdk_version: '' },
        google_ads_sdk: { sdk_available: false },
        ima_sdk: { sdk_available: false },
      },
      video_session: {
        page_type: 'video',
        player_remote_played: false,
        enable_sampling: false,
        url_path: `${channelSlug}/videos/${vodId}`,
        autoplay_behaviour: 'auto',
        play_muted: false,
        viewer_connection_type: '',
      },
      user_session: {
        session_id: crypto.randomUUID(),
        player_device_id: crypto.randomUUID(),
        browser_lang: 'en',
        non_personalised_ads: true,
        gdpr: 0,
      },
    }),
  });

  if (!playbackRes.ok) {
    const errText = await playbackRes.text();
    return new Response(JSON.stringify({ error: `Playback request failed: ${errText.slice(0, 200)}` }), { status: playbackRes.status });
  }

  const playbackData: any = await playbackRes.json();
  const vodSessionUrl = playbackData?.playback_url?.vod_session || '';
  const fallbackVod = playbackData?.playback_url?.vod || '';
  const fallbackLive = playbackData?.playback_url?.live || '';
  const thumbnail = playbackData?.playback_url?.thumbnail || '';

  let manifestUrl = '';
  if (vodSessionUrl && isAllowed(vodSessionUrl)) {
    const sessionRes = await fetch(vodSessionUrl, {
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0',
      },
    });
    if (sessionRes.ok) {
      const sessionData: any = await sessionRes.json();
      manifestUrl = sessionData?.manifestUrl || '';
    }
  }

  return new Response(JSON.stringify({ src: manifestUrl || fallbackVod || fallbackLive, thumbnail }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

export default async function handler(request: Request) {
  const { searchParams } = new URL(request.url);
  const vod = searchParams.get('vod') || '';
  if (vod) {
    const channel = searchParams.get('channel') || 'vilon';
    if (!UUID_RE.test(vod) || !SLUG_RE.test(channel)) {
      return new Response(JSON.stringify({ error: 'Invalid vod or channel parameter' }), { status: 400 });
    }
    try {
      return await resolveVodPlayback(vod, channel);
    } catch (error: any) {
      return new Response(JSON.stringify({ error: `Internal Server Error: ${error.message}` }), { status: 500 });
    }
  }

  const endpoint = searchParams.get('endpoint') || '';

  if (!endpoint) {
    return new Response(JSON.stringify({ error: 'Endpoint is required' }), { status: 400 });
  }
  if (!isAllowed(endpoint)) {
    return new Response(JSON.stringify({ error: 'Endpoint not allowed' }), { status: 403 });
  }

  try {
    // الخادم الخاص بك (Vercel) هو من سيقوم بالطلب الآن وليس المتصفح
    const apiResponse = await fetch(endpoint, {
      headers: {
        'Accept': 'application/json',
        // UA مختصر فقط — الـ UA الكامل يفعّل حظر Kick الأمني (403)
        'User-Agent': 'Mozilla/5.0',
      },
    });

    if (!apiResponse.ok) {
      const errorText = await apiResponse.text();
      return new Response(JSON.stringify({ error: `API request failed: ${errorText.slice(0, 200)}` }), { status: apiResponse.status });
    }

    const data = await apiResponse.json();

    // إرجاع البيانات الصافية للمتصفح مع تفعيل الكاش في سيرفرات Vercel
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { 
        'Content-Type': 'application/json',
        'Cache-Control': 's-maxage=15, stale-while-revalidate=15' // كاش قصير لظهور البثوث الجديدة تلقائياً بسرعة
      },
    });

  } catch (error: any) {
    return new Response(JSON.stringify({ error: `Internal Server Error: ${error.message}` }), { status: 500 });
  }
}
