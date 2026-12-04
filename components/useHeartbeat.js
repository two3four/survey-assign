'use client';
import { useEffect } from 'react';

// Tells the server this user is here. Skips beats while the tab is hidden.
export default function useHeartbeat() {
  useEffect(() => {
    const beat = () => {
      if (document.visibilityState === 'visible') fetch('/api/heartbeat', { method: 'POST' }).catch(() => {});
    };
    beat();
    const t = setInterval(beat, 60000);
    document.addEventListener('visibilitychange', beat);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', beat);
    };
  }, []);
}
