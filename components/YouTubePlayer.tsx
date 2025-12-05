import React, { useEffect, useRef, useState } from 'react';

declare global {
  interface Window {
    onYouTubeIframeAPIReady: () => void;
    YT: any;
  }
}

interface YouTubePlayerProps {
  videoId: string;
  onReady: () => void;
  onStateChange?: (event: any) => void;
}

export const YouTubePlayer: React.FC<YouTubePlayerProps> = ({ videoId, onReady, onStateChange }) => {
  const playerRef = useRef<any>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [apiReady, setApiReady] = useState(false);

  useEffect(() => {
    if (!window.YT) {
      const tag = document.createElement('script');
      tag.src = "https://www.youtube.com/iframe_api";
      const firstScriptTag = document.getElementsByTagName('script')[0];
      firstScriptTag.parentNode?.insertBefore(tag, firstScriptTag);

      window.onYouTubeIframeAPIReady = () => {
        setApiReady(true);
      };
    } else {
      setApiReady(true);
    }
  }, []);

  useEffect(() => {
    if (apiReady && containerRef.current && videoId) {
      // Clean up previous player if exists
      if (playerRef.current) {
        playerRef.current.destroy();
      }

      playerRef.current = new window.YT.Player(containerRef.current, {
        height: '100%',
        width: '100%',
        videoId: videoId,
        playerVars: {
          'playsinline': 1,
          'controls': 1,
          'enablejsapi': 1,
          'modestbranding': 1,
          'rel': 0,
        },
        events: {
          'onReady': onReady,
          'onStateChange': onStateChange
        }
      });
    }
  }, [apiReady, videoId]); // Re-run when videoId changes

  return (
    <div className="w-full h-full rounded-lg overflow-hidden shadow-2xl border border-gray-800 bg-black">
      <div ref={containerRef} className="w-full h-full" />
    </div>
  );
};