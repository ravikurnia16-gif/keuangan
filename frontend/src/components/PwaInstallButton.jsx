import React, { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';

let savedDeferredPrompt = null;

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    savedDeferredPrompt = e;
    window.dispatchEvent(new CustomEvent('pwa-prompt-ready'));
  });
}

export default function PwaInstallButton({ compact = false }) {
  const [deferredPrompt, setDeferredPrompt] = useState(savedDeferredPrompt);
  const [isInstalled, setIsInstalled] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);

  const isIos =
    typeof navigator !== 'undefined' &&
    /iphone|ipad|ipod/i.test(navigator.userAgent || '') &&
    !window.MSStream;

  useEffect(() => {
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
    setIsInstalled(Boolean(standalone));

    function onReady() {
      setDeferredPrompt(savedDeferredPrompt);
    }
    function onInstalled() {
      savedDeferredPrompt = null;
      setDeferredPrompt(null);
      setIsInstalled(true);
    }

    window.addEventListener('pwa-prompt-ready', onReady);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('pwa-prompt-ready', onReady);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (isInstalled) {
    return null;
  }

  async function handleInstallClick() {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        savedDeferredPrompt = null;
        setDeferredPrompt(null);
      }
      return;
    }
    setShowGuideModal(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className={compact ? 'btn btn-outline btn-sm' : 'btn btn-outline'}
        style={{
          borderColor: '#0f766e',
          color: '#0f766e',
          background: '#f0fdfa',
        }}
        title="Pasang aplikasi ke layar utama HP / Desktop"
      >
        <Download size={15} /> {compact ? <>Install<span className="hide-xs"> Aplikasi</span></> : 'Install Aplikasi'}
      </button>

      {showGuideModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            display: 'grid',
            placeItems: 'center',
            padding: 20,
            zIndex: 90,
          }}
          onClick={() => setShowGuideModal(false)}
        >
          <div className="card" style={{ maxWidth: 420, width: '100%' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Smartphone size={18} color="#0f766e" /> Pasang Aplikasi (PWA)
              </h3>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowGuideModal(false)}>
                <X size={15} />
              </button>
            </div>
            {isIos ? (
              <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, lineHeight: 1.65, color: '#334155' }}>
                <li>Buka website ini menggunakan browser <strong>Safari</strong> di iPhone/iPad.</li>
                <li>Ketuk ikon <strong>Share</strong> (kotak dengan panah ke atas) di bagian bawah/atas layar.</li>
                <li>Pilih <strong>Add to Home Screen / Tambahkan ke Layar Utama</strong>, lalu ketuk <strong>Add</strong>.</li>
              </ol>
            ) : (
              <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, lineHeight: 1.65, color: '#334155' }}>
                <li>Pastikan aplikasi diakses lewat <strong>HTTPS</strong> (domain EasyPanel Anda) atau <code>localhost</code>.</li>
                <li>Di <strong>Chrome Android</strong>: ketuk menu titik tiga (⋮) di kanan atas → pilih <strong>Install app / Tambahkan ke layar utama</strong>.</li>
                <li>Di <strong>Chrome / Edge Desktop</strong>: klik ikon layar+panah di sebelah kanan kolom URL → klik <strong>Install</strong>.</li>
              </ol>
            )}
          </div>
        </div>
      )}
    </>
  );
}
