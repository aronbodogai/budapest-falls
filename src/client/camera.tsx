import { useEffect, useRef, useState } from 'react';
import { useText } from './text';

/** The camera needs HTTPS or localhost. Elsewhere the phone's own camera app still works. */
export const hasCamera = () => 'mediaDevices' in navigator;

/** Shows the back camera until it sees the QR code of a waiting TV. */
export function Camera({ found }: { found: (screen: string) => void }) {
  const { ui } = useText();
  const video = useRef<HTMLVideoElement>(null);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let stop = false;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    async function start() {
      // The reader is loaded only here, because iPhones have none of their own.
      const [{ default: read }, opened] = await Promise.all([import('jsqr'),
        navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } }).then(media => stream = media)]);
      if (stop) return opened.getTracks().forEach(track => track.stop());
      const view = video.current!;
      view.srcObject = opened;
      await view.play();
      function look() {
        if (stop) return;
        const scale = Math.min(1, 720 / Math.max(view.videoWidth, view.videoHeight, 1));
        canvas.width = Math.max(1, Math.round(view.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(view.videoHeight * scale));
        context.drawImage(view, 0, 0, canvas.width, canvas.height);
        const text = read(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data;
        const screen = text && /\/connect\/([0-9a-f]{32})$/.exec(text)?.[1];
        if (screen) return found(screen);
        timer = setTimeout(look, 150);
      }
      look();
    }
    start().catch(() => { if (!stop) setBlocked(true); });
    return () => {
      stop = true;
      clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
    };
  }, []);
  return blocked ? <p className="error" role="alert">{ui.cameraBlocked}</p> :
    <><video ref={video} className="camera" muted playsInline aria-label={ui.cameraView} /><p className="note">{ui.cameraHelp}</p></>;
}
