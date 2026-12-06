import { LOADING_SCREENS, MEDIA, useMedia } from '../media.ts';

/** Shown while a view prepares. Uses a generated illustration when one ships with the build. */
export function LoadingScreen({ text, seed = '' }: { text: string; seed?: string }) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const url = useMedia(MEDIA.loading((h % LOADING_SCREENS) + 1));
  return (
    <div className={`loading-system ${url ? 'with-art' : ''}`} data-testid="loading-screen">
      {url && <img className="ls-art" src={url} alt="" />}
      <span className="ls-text">{text}</span>
      {url && <span className="ls-note">Illustration, not a simulation view</span>}
    </div>
  );
}
