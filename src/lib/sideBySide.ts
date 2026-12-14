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

/**
 * One-shot full-screen capture: asks for a fresh share each time (pick
 * "Entire screen"), grabs one frame, then stops every track so the sharing
 * window closes right away.
 */
export async function captureScreenOnce(): Promise<File> {
  const media = await navigator.mediaDevices.getDisplayMedia({
    video: {frameRate: 5},
    audio: false,
  } as DisplayMediaStreamOptions);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = media;
    await video.play();
    await new Promise((r) => setTimeout(r, 250));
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
  } finally {
    media.getTracks().forEach((t) => t.stop());
  }
}

/* ---------- Screen recording (with mic) for evidence ---------- */

export interface ScreenRecording {
  /** True when a microphone track was included. */
  hasMic: boolean;
  /** Stops recording, closes the share window, and returns the video file. */
  stop: () => Promise<File>;
  /** Stops and discards (no file produced). */
  cancel: () => void;
}

export function canRecordScreen(): boolean {
  return canCaptureScreen() && typeof MediaRecorder !== 'undefined';
}

/**
 * Records the chosen screen/window/tab plus the microphone (when allowed).
 * `onEnded` fires if the user stops sharing from the browser's own UI.
 */
export async function startScreenRecording(opts?: {
  onEnded?: (file: File) => void;
}): Promise<ScreenRecording> {
  let display: MediaStream;
  try {
    display = await navigator.mediaDevices.getDisplayMedia({
      video: {frameRate: 30},
      audio: true,
    } as DisplayMediaStreamOptions);
  } catch (err) {
    // User cancelling the picker stays cancelled; other browsers that reject
    // display-audio get a video-only retry.
    if (err instanceof DOMException && err.name === 'NotAllowedError') throw err;
    display = await navigator.mediaDevices.getDisplayMedia({
      video: {frameRate: 30},
      audio: false,
    } as DisplayMediaStreamOptions);
  }
  let mic: MediaStream | null = null;
  try {
    mic = await navigator.mediaDevices.getUserMedia({audio: true});
  } catch {
    mic = null; // mic optional: record screen silently rather than fail
  }
  const tracks = [
    ...display.getVideoTracks(),
    ...display.getAudioTracks(),
    ...(mic ? mic.getAudioTracks() : []),
  ];
  const combined = new MediaStream(tracks);
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4',
  ];
  const mimeType =
    candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const recorder = mimeType
    ? new MediaRecorder(combined, {mimeType})
    : new MediaRecorder(combined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  const ext = (recorder.mimeType || 'video/webm').includes('mp4') ? 'mp4' : 'webm';
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  let stopPromise: Promise<File> | null = null;
  const finish = (): Promise<File> => {
    if (stopPromise) return stopPromise;
    stopPromise = (async () => {
      if (recorder.state !== 'inactive') recorder.stop();
      await stopped;
      display.getTracks().forEach((t) => t.stop());
      mic?.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, {type: recorder.mimeType || 'video/webm'});
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      return new File([blob], `screen-recording-${stamp}.${ext}`, {
        // Strip codec parameters ("video/webm;codecs=vp9,opus") — upload
        // validation expects the bare media type.
        type: (blob.type || 'video/webm').split(';')[0].trim(),
      });
    })();
    return stopPromise;
  };
  let manualStop = false;
  display.getVideoTracks()[0]?.addEventListener('ended', () => {
    // Browser "Stop sharing" ends the track: finish + hand over the file,
    // unless the caller already stopped us manually (they upload it then).
    void finish()
      .then((f) => {
        if (!manualStop) opts?.onEnded?.(f);
      })
      .catch(() => {});
  });
  recorder.start(1000);
  return {
    hasMic: Boolean(mic && mic.getAudioTracks().length > 0),
    stop: () => {
      manualStop = true;
      return finish();
    },
    cancel: () => {
      chunks.length = 0;
      if (recorder.state !== 'inactive') recorder.stop();
      display.getTracks().forEach((t) => t.stop());
      mic?.getTracks().forEach((t) => t.stop());
    },
  };
}

/* ---------- Browser / OS detection for the log form ---------- */

declare global {
  interface Navigator {
    userAgentData?: {
      platform?: string;
      brands?: {brand: string; version: string}[];
      getHighEntropyValues?: (hints: string[]) => Promise<{
        platform?: string;
        fullVersionList?: {brand: string; version: string}[];
      }>;
    };
  }
}

function osFromUserAgent(ua: string, platformHint?: string): string {
  const p = (platformHint || '').toLowerCase();
  if (/android/.test(ua)) return 'Android';
  if (/iphone|ipad|ipod/.test(ua)) return 'iOS';
  if (/windows/.test(ua) || p.includes('win')) return 'Windows';
  if (/mac os|macintosh/.test(ua) || p.includes('mac')) return 'macOS';
  if (/linux/.test(ua)) return 'Linux';
  return platformHint || 'Unknown OS';
}

function browserFromUserAgent(ua: string): {name: string; major: string} {
  const m = (re: RegExp) => re.exec(ua)?.[1];
  let v: string | undefined;
  if ((v = m(/Edg\/(\d+)/))) return {name: 'Microsoft Edge', major: v};
  if ((v = m(/OPR\/(\d+)/)) || (v = m(/Opera\/(\d+)/))) return {name: 'Opera', major: v};
  if ((v = m(/Firefox\/(\d+)/))) return {name: 'Firefox', major: v};
  if ((v = m(/Chrome\/(\d+)/))) return {name: 'Chrome', major: v};
  if ((v = m(/Version\/(\d+).*Safari/))) return {name: 'Safari', major: v};
  return {name: 'Browser', major: ''};
}

/** e.g. "Chrome 126 · Windows" — best-effort, never throws. */
export async function detectBrowserAndOs(): Promise<string> {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  try {
    const data = navigator.userAgentData;
    if (data?.getHighEntropyValues) {
      const hi = await data.getHighEntropyValues(['platform', 'fullVersionList']);
      const list = hi.fullVersionList?.filter((b) => b.brand !== 'Not/A)Brand') ?? [];
      const clean = list.find((b) => !/not\.a\/brand/i.test(b.brand));
      const brand = clean?.brand?.replace(/\s*-\s*.*$/, '').trim();
      const major = clean?.version?.split('.')[0];
      if (brand) {
        return `${brand}${major ? ` ${major}` : ''} · ${osFromUserAgent(ua, hi.platform)}`;
      }
    }
    const b = browserFromUserAgent(ua);
    return `${b.name}${b.major ? ` ${b.major}` : ''} · ${osFromUserAgent(ua)}`;
  } catch {
    const b = browserFromUserAgent(ua);
    return `${b.name}${b.major ? ` ${b.major}` : ''} · ${osFromUserAgent(ua)}`;
  }
}
