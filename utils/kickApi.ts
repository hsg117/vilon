export async function kickFetch(endpoint: string, cacheBust = true): Promise<any> {
    // استخدام البروكسي الخاص بنا الذي أنشأناه في Vercel
    const proxyUrl = `/api/kick?endpoint=${encodeURIComponent(endpoint)}`;

    try {
        const response = await fetch(proxyUrl, {
            headers: { 'Accept': 'application/json' }
        });

        if (!response.ok) {
            throw new Error(`Proxy failed with status ${response.status}`);
        }
        
        const data = await response.json();
        return data;

    } catch (error) {
        console.error(`[kickFetch] Failed for ${endpoint}:`, error);
        return null; // في حالة الفشل، نرجع null بأمان
    }
}

const parseUtcMs = (raw?: string): number => {
    if (!raw) return 0;
    const iso = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
    const ms = Date.parse(iso);
    return Number.isFinite(ms) ? ms : 0;
};

/**
 * يجلب قائمة البثوث السابقة من v2 ويربط كل تسجيل بمعرّفه الحقيقي من web.kick.com
 * لأن واجهة v2 أصبحت ترجع source فارغاً و slug/uuid لا يفتحان صفحة الفيديو على Kick.
 */
export async function fetchKickVideos(channelSlug: string, channelId?: number): Promise<any[]> {
    const [v2Raw, webRaw] = await Promise.all([
        kickFetch(`https://kick.com/api/v2/channels/${channelSlug}/videos`, true),
        channelId ? kickFetch(`https://web.kick.com/api/v1/channels/${channelId}/videos`, true) : Promise.resolve(null),
    ]);

    const v2Data = v2Raw?.data || v2Raw;
    const v2List: any[] = v2Data?.videos || (Array.isArray(v2Data) ? v2Data : []);
    const webList: any[] = Array.isArray(webRaw?.data) ? webRaw.data : [];

    if (!webList.length) return v2List;

    return v2List.map((v, i) => {
        const vStart = parseUtcMs(v?.start_time || v?.created_at);
        const match =
            webList.find(w => vStart && Math.abs(parseUtcMs(w?.start_time) - vStart) < 120_000) ||
            webList.find(w => w?.title && (w.title === v?.session_title || w.title === v?.title)) ||
            (webList.length === v2List.length ? webList[i] : undefined);
        return match?.id ? { ...v, webId: String(match.id) } : v;
    });
}