/**
 * Side-by-side testing: a small always-on-top log window (like a Meet
 * picture-in-picture) next to the app being tested.
 *
 * The mini window shows the normal pages in a compact frame. It is marked by
 * its window name, which survives navigation inside it and never leaks into
 * the main tab.
 */
const COMPACT_NAME = 'tp-compact';

export function isCompactWindow(): boolean {
  if (typeof window === 'undefined') return false;
  return window.name === COMPACT_NAME || new URLSearchParams(window.location.search).get('compact') === '1';
}

/** Inside the test studio's log pane (the studio shows the clock itself). */
export function isInsideStudio(): boolean {
  try {
    return window.parent !== window && /\/campaign\/[^/]+\/test$/.test(window.parent.location.pathname);
  } catch {
    return false;
  }
}

type DocPip = {requestWindow: (o: {width: number; height: number}) => Promise<Window>; window: Window | null};

export function canFloatOnTop(): boolean {
  return typeof window !== 'undefined' && 'documentPictureInPicture' in window;
}

/** Opens the log form in a floating window. Returns how it was opened. */
export async function popOutLogWindow(campaignId: string): Promise<'floating' | 'window' | 'blocked'> {
  const url = `/campaign/${encodeURIComponent(campaignId)}/log?compact=1`;
  const pip = (window as unknown as {documentPictureInPicture?: DocPip}).documentPictureInPicture;
  if (pip) {
    try {
      const existing = pip.window;
      const w = existing ?? (await pip.requestWindow({width: 420, height: 720}));
      const doc = w.document;
      doc.title = 'TestPool log';
      doc.body.style.margin = '0';
      doc.body.style.background = '#f8fafc';
      doc.body.replaceChildren();
      const frame = doc.createElement('iframe');
      frame.name = COMPACT_NAME;
      frame.src = url;
      frame.allow = 'display-capture; clipboard-read; clipboard-write';
      frame.style.cssText = 'border:0;width:100vw;height:100vh;display:block';
      doc.body.appendChild(frame);
      return 'floating';
    } catch {
      // fall through to a normal window
    }
  }
  const width = 440;
  const left = Math.max(0, (window.screen.availWidth || 1280) - width);
  const height = window.screen.availHeight || 800;
  const w = window.open(url, COMPACT_NAME, `popup,width=${width},height=${height},left=${left},top=0`);
  if (!w) return 'blocked';
  w.focus();
  return 'window';
}

/** Opens the app under test in its own window on the left. */
export function openAppBeside(appUrl: string): boolean {
  const avail = window.screen.availWidth || 1280;
  const width = Math.max(360, avail - 460);
  const height = window.screen.availHeight || 800;
  const w = window.open(appUrl, 'tp-app', `popup,width=${width},height=${height},left=0,top=0`);
  if (!w) return false;
  w.focus();
  return true;
}

/* ---------- Screen capture for evidence ---------- */

let stream: MediaStream | null = null;

export function canCaptureScreen(): boolean {
  return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia);
}

export function isSharingScreen(): boolean {
  return Boolean(stream && stream.getVideoTracks().some((t) => t.readyState === 'live'));
}

export function stopScreenShare(): void {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}

/**
 * Grabs one frame of a shared window/tab as a PNG file. The first call asks
 * which window to share; later calls reuse it until sharing stops.
 */
export async function captureScreenshot(): Promise<File> {
  if (!isSharingScreen()) {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: {frameRate: 5},
      audio: false,
    } as DisplayMediaStreamOptions);
    stream.getVideoTracks()[0]?.addEventListener('ended', () => {
      stream = null;
    });
  }
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  await video.play();
  await new Promise((r) => setTimeout(r, 150));
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d')!.drawImage(video, 0, 0);
  video.pause();
  video.srcObject = null;
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
  if (!blob) throw new Error('Could not capture the screen');
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  return new File([blob], `screenshot-${stamp}.png`, {type: 'image/png'});
}
