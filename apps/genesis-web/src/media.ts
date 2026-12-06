import { useEffect, useState } from 'react';

/**
 * Optional generated media (art, music, narration), made once with Higgsfield.
 * None of it is simulation output: it only decorates menus, cards and tutorials,
 * and the game runs the same without it. A file counts as present when a HEAD
 * request succeeds and the host did not answer with its HTML fallback page.
 */
const probes = new Map<string, Promise<string | null>>();

export function probeMedia(file: string): Promise<string | null> {
  let p = probes.get(file);
  if (!p) {
    p = fetch(file, { method: 'HEAD' })
      .then((r) => (r.ok && !(r.headers.get('content-type') ?? '').startsWith('text/html') ? new URL(file, document.baseURI).href : null))
      .catch(() => null);
    probes.set(file, p);
  }
  return p;
}

/** Absolute URL of `file` once it is known to ship with the build, else null. */
export function useMedia(file: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    setUrl(null);
    if (!file) return;
    let live = true;
    void probeMedia(file).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [file]);
  return url;
}

export const MEDIA = {
  keyArt: 'art/key-art.webp',
  theme: 'audio/theme.mp3',
  chapter: (n: number) => `art/chapter-${n}.webp`,
  theory: (id: string) => `art/theory-${id}.webp`,
  loading: (n: number) => `art/loading-${n}.webp`,
  voice: (key: string) => `audio/vo/${key}.mp3`,
  /** Optional species portrait for the lineage codex; a code-drawn silhouette is shown without it. */
  species: (id: string) => `art/species-${id}.webp`,
} as const;

export const LOADING_SCREENS = 4;
