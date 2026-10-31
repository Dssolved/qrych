import { useEffect, useState } from 'react';

/**
 * false on the first render, true right after the first frame is on screen.
 * Lets a screen paint its top part immediately and add heavy, below-the-fold parts a frame later.
 */
export function useAfterFirstFrame(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return ready;
}
