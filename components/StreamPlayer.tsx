import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';

interface StreamPlayerProps {
  channelSlug: string;
  playbackUrl?: string;
}

const nativeHls = (video: HTMLVideoElement) =>
  video.canPlayType('application/vnd.apple.mpegurl') !== '' || video.canPlayType('application/x-mpegURL') !== '';

/** مشغّل المسرح — يشغّل البث المباشر عبر HLS مباشرة مع رجوع تلقائي لـ iframe كيك عند الحاجة */
export const StreamPlayer: React.FC<StreamPlayerProps> = ({ channelSlug, playbackUrl }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [useIframe, setUseIframe] = useState(!playbackUrl);

  useEffect(() => {
    setUseIframe(!playbackUrl);
  }, [playbackUrl]);

  useEffect(() => {
    if (useIframe || !playbackUrl) return;
    const video = videoRef.current;
    if (!video) return;

    let hls: Hls | null = null;
    if (Hls.isSupported()) {
      hls = new Hls({ enableWorker: true, lowLatencyMode: true, backBufferLength: 30 });
      hls.loadSource(playbackUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(() => undefined);
      });
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) setUseIframe(true);
      });
    } else if (nativeHls(video)) {
      video.src = playbackUrl;
      video.addEventListener('loadedmetadata', () => { video.play().catch(() => undefined); }, { once: true });
      video.addEventListener('error', () => setUseIframe(true), { once: true });
    } else {
      setUseIframe(true);
    }

    return () => { if (hls) hls.destroy(); };
  }, [playbackUrl, useIframe]);

  if (useIframe) {
    return (
      <iframe
        src={`https://player.kick.com/${channelSlug}?autoplay=true&muted=true`}
        className="w-full h-full border-0 bg-black"
        allow="autoplay; fullscreen; picture-in-picture"
        allowFullScreen
        title="Kick Stream"
      />
    );
  }

  return (
    <video
      ref={videoRef}
      controls
      autoPlay
      muted
      playsInline
      className="w-full h-full bg-black"
      onError={() => setUseIframe(true)}
    />
  );
};
