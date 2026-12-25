import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Dialog } from './dialog';
import { useText } from './text';


export function useQr(link: string, width: number) {
  const [qr, setQr] = useState('');
  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(link, { width, margin: 2, color: { dark: '#1a1c19', light: '#ffffff' } }).then(data => { if (active) setQr(data); });
    return () => { active = false; };
  }, [link, width]);
  return qr;
}

export function useInvite(room: string, width: number) {
  const link = new URL('/?room=' + room, location.origin).href;
  return { qr: useQr(link, width), link };
}

export function Invite({ room, close }: { room: string; close: () => void }) {
  const { ui, fill } = useText();
  const { qr, link } = useInvite(room, 480);
  const [copied, setCopied] = useState(false);
  return <Dialog title={ui.invite} close={close}>
    <p>{fill(ui.inviteHelp, { code: room })}</p>
    {qr && <img className="invite-qr" src={qr} alt={ui.inviteQr} />}
    <input readOnly aria-label={ui.invite} value={link} onFocus={event => event.currentTarget.select()} />
    <div className="buttons">
      {/* The clipboard needs HTTPS or localhost. On the home network the link above can still be selected. */}
      {'clipboard' in navigator && <button type="button" className="plain" onClick={() => {
        void navigator.clipboard.writeText(link).then(() => setCopied(true));
      }}>{copied ? ui.copied : ui.copy}</button>}
      <button type="button" className="main" onClick={close}>{ui.close}</button>
    </div>
  </Dialog>;
}
