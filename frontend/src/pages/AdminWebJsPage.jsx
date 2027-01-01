import React, { useEffect, useState } from 'react';
import { QrCode, RefreshCw, Power, Send, Save, CheckCircle2, AlertCircle, Smartphone, Inbox, RotateCcw, Trash2, Play } from 'lucide-react';
import { apiRequest } from '../lib/api';
import WaScheduleManager from '../components/WaScheduleManager';
import WaNumberHint from '../components/WaNumberHint';

const STATE_LABELS = {
  disconnected: { text: 'Belum Terhubung', badge: 'badge-slate' },
  initializing: { text: 'Menyiapkan Chromium & WA Web JS...', badge: 'badge-amber' },
  qr_ready: { text: 'Siap Scan QR Code', badge: 'badge-blue' },
  authenticated: { text: 'Terautentikasi, menyinkronkan...', badge: 'badge-blue' },
  ready: { text: 'Terhubung & Siap Mengirim', badge: 'badge-green' },
  error: { text: 'Gagal / Error', badge: 'badge-red' },
};

const OUTBOX_STATUS_META = {
  queued: { text: 'Di Antrean', badge: 'badge-blue' },
  waiting_connection: { text: 'Menunggu Koneksi WA', badge: 'badge-amber' },
  typing: { text: 'Sedang Mengetik...', badge: 'badge-blue' },
  sending: { text: 'Mengirim...', badge: 'badge-blue' },
  sent: { text: 'Terkirim', badge: 'badge-green' },
  failed: { text: 'Gagal', badge: 'badge-red' },
  cancelled: { text: 'Dibatalkan', badge: 'badge-slate' },
};

export default function AdminWebJsPage() {
  const [waStatus, setWaStatus] = useState({ state: 'disconnected' });
  const [settings, setSettings] = useState({
    is_enabled: 1,
    auto_init_on_start: 0,
    target_numbers: '',
    notify_on_allocation: 1,
    notify_on_expense: 0,
    notify_on_low_balance: 1,
    low_balance_threshold_pct: 20,
    bill_reminder_day: 20,
    allocation_template: '',
  });
  const [outboxItems, setOutboxItems] = useState([]);
  const [outboxSummary, setOutboxSummary] = useState({
    queued: 0,
    waiting_connection: 0,
    typing: 0,
    sending: 0,
    sent: 0,
    failed: 0,
  });
  const [logs, setLogs] = useState([]);
  const [testRecipient, setTestRecipient] = useState('');
  const [testMessage, setTestMessage] = useState(
    '✅ Tes WhatsApp Web JS dari Sistem Informasi Keuangan Keluarga berhasil!'
  );
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function loadAll() {
    try {
      const [stRes, cfgRes, outboxRes, logRes] = await Promise.all([
        apiRequest('/whatsapp/status'),
        apiRequest('/whatsapp/settings'),
        apiRequest('/whatsapp/outbox'),
        apiRequest('/whatsapp/logs'),
      ]);
      setWaStatus(stRes.status || { state: 'disconnected' });
      if (cfgRes.settings) setSettings(cfgRes.settings);
      setOutboxItems(outboxRes.items || []);
      if (outboxRes.summary) setOutboxSummary(outboxRes.summary);
      setLogs(logRes.logs || []);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  // Poll status & kantong antrean otomatis saat QR / mengetik / mengirim / menunggu reconnect
  useEffect(() => {
    const hasActiveOutbox = outboxItems.some((item) => ['queued', 'typing', 'sending'].includes(item.status));
    const shouldPoll =
      ['initializing', 'qr_ready', 'authenticated'].includes(waStatus.state) ||
      hasActiveOutbox ||
      (waStatus.state === 'ready' && Number(outboxSummary.waiting_connection || 0) > 0);
    if (!shouldPoll) {
      return undefined;
    }
    const timer = setInterval(async () => {
      try {
        const [stRes, outboxRes, logRes] = await Promise.all([
          apiRequest('/whatsapp/status'),
          apiRequest('/whatsapp/outbox'),
          apiRequest('/whatsapp/logs'),
        ]);
        setWaStatus(stRes.status || { state: 'disconnected' });
        setOutboxItems(outboxRes.items || []);
        if (outboxRes.summary) setOutboxSummary(outboxRes.summary);
        setLogs(logRes.logs || []);
      } catch (_) {}
    }, 2500);
    return () => clearInterval(timer);
  }, [waStatus.state, outboxItems, outboxSummary.waiting_connection]);

  async function handleInitWa() {
    setError('');
    setMessage('');
    try {
      const res = await apiRequest('/whatsapp/init', { method: 'POST' });
      setWaStatus(res.status);
      setMessage(res.message);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDisconnect(logout = false) {
    setError('');
    setMessage('');
    try {
      const res = await apiRequest('/whatsapp/disconnect', {
        method: 'POST',
        body: JSON.stringify({ logout }),
      });
      setWaStatus(res.status);
      setMessage(res.message);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSaveSettings(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const res = await apiRequest('/whatsapp/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      setMessage(res.message);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSendTest(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const res = await apiRequest('/whatsapp/send-test', {
        method: 'POST',
        body: JSON.stringify({
          recipient: testRecipient || settings.target_numbers,
          message: testMessage,
        }),
      });
      setMessage(res.message);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSendSummary() {
    setError('');
    setMessage('');
    try {
      const res = await apiRequest('/whatsapp/send-summary', {
        method: 'POST',
        body: JSON.stringify({
          recipient: testRecipient || settings.target_numbers,
        }),
      });
      setMessage(res.message);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleProcessOutbox() {
    setError('');
    setMessage('');
    try {
      const res = await apiRequest('/whatsapp/outbox/process', { method: 'POST' });
      setMessage(res.message);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRetryOutbox(id) {
    setError('');
    setMessage('');
    try {
      const res = await apiRequest(`/whatsapp/outbox/${id}/retry`, { method: 'POST' });
      setMessage(res.message);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteOutbox(id) {
    setError('');
    setMessage('');
    try {
      const res = await apiRequest(`/whatsapp/outbox/${id}`, { method: 'DELETE' });
      setMessage(res.message);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  const badgeMeta = STATE_LABELS[waStatus.state] || STATE_LABELS.disconnected;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Admin Panel: WhatsApp Web JS Gateway</h1>
          <p className="page-subtitle">
            Hubungkan WhatsApp dengan <code>whatsapp-web.js</code> (Scan QR langsung dari halaman Admin) untuk kirim slip alokasi gaji bulanan & peringatan saldo menipis.
          </p>
        </div>
        <button type="button" className="btn btn-outline" onClick={loadAll}>
          <RefreshCw size={15} /> Refresh Status
        </button>
      </div>

      {message && (
        <div className="alert alert-success">
          <CheckCircle2 size={18} /> <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="alert alert-error">
          <AlertCircle size={18} /> <span>{error}</span>
        </div>
      )}

      <div className="grid-2" style={{ alignItems: 'start', marginBottom: 22 }}>
        {/* Status & QR Code */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Smartphone size={18} /> Koneksi Perangkat WhatsApp
            </h3>
            <span className={`badge ${badgeMeta.badge}`}>{badgeMeta.text}</span>
          </div>

          <div
            style={{
              background: '#f8fafc',
              border: '1px dashed #cbd5e1',
              borderRadius: 12,
              padding: 20,
              textAlign: 'center',
              marginBottom: 16,
              minHeight: 240,
              display: 'grid',
              placeItems: 'center',
            }}
          >
            {waStatus.state === 'qr_ready' && waStatus.qrDataUrl ? (
              <div>
                <img src={waStatus.qrDataUrl} alt="QR WhatsApp Web JS" style={{ width: 220, height: 220, borderRadius: 10 }} />
                <div style={{ fontSize: 12.5, color: '#475569', marginTop: 8 }}>
                  Buka WhatsApp di HP → Perangkat Tertaut → Tautkan Perangkat → Scan QR ini
                </div>
              </div>
            ) : waStatus.state === 'ready' ? (
              <div>
                <CheckCircle2 size={44} color="#16a34a" />
                <div style={{ fontWeight: 800, fontSize: 16, marginTop: 10 }}>
                  {waStatus.connectedName || 'WhatsApp Aktif'}
                </div>
                <div className="mono" style={{ fontSize: 13, color: '#64748b', marginTop: 4 }}>
                  +{waStatus.connectedPhone || '-'}
                </div>
              </div>
            ) : (
              <div style={{ width: '100%', maxWidth: '100%', overflow: 'hidden' }}>
                <QrCode size={42} color="#94a3b8" />
                <div style={{ fontSize: 13.5, color: '#475569', marginTop: 10, maxWidth: 340, marginInline: 'auto' }}>
                  {waStatus.state === 'initializing'
                    ? 'Sedang menyiapkan browser headless & QR Code...'
                    : 'Klik tombol di bawah untuk memulai sesi WhatsApp Web JS dan menampilkan QR Code.'}
                </div>
                {waStatus.lastError && (
                  <div
                    style={{
                      fontSize: 12,
                      color: '#be123c',
                      marginTop: 8,
                      textAlign: 'left',
                      background: '#fff1f2',
                      border: '1px solid #fecdd3',
                      borderRadius: 8,
                      padding: '8px 10px',
                      maxHeight: 150,
                      overflowY: 'auto',
                      overflowWrap: 'anywhere',
                      wordBreak: 'break-word',
                    }}
                  >
                    <strong>Info Error:</strong> {waStatus.lastError}
                  </div>
                )}
                <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 8, overflowWrap: 'anywhere' }}>
                  Browser terdeteksi: <code>{waStatus.executablePath || 'Auto-detect Puppeteer'}</code>
                </div>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleInitWa}
              disabled={['initializing', 'qr_ready', 'ready'].includes(waStatus.state)}
            >
              <QrCode size={16} /> Mulai & Munculkan QR
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => handleDisconnect(false)}
              disabled={waStatus.state === 'disconnected'}
            >
              <Power size={16} /> Putus Koneksi
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => handleDisconnect(true)}
              disabled={waStatus.state === 'disconnected'}
            >
              Logout Sesi WA
            </button>
          </div>
          <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 12, lineHeight: 1.5 }}>
            <div>
              Sesi tersimpan:{' '}
              <strong>{waStatus.hasSavedSession ? 'Ya (otomatis terhubung saat restart)' : 'Belum ada (perlu scan QR 1x)'}</strong>
            </div>
            <div>
              Folder sesi WA: <code className="mono">{waStatus.authPath || './.wwebjs_auth'}</code>
            </div>
          </div>
        </div>

        {/* Uji Kirim Pesan & Ringkasan Saldo */}
        <div className="card">
          <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 800 }}>Kirim Tes & Ringkasan Saldo WA</h3>
          <form onSubmit={handleSendTest}>
            <div className="field">
              <label>Nomor Tujuan Uji (kosongkan untuk memakai nomor default)</label>
              <input
                className="input mono"
                placeholder="Contoh: 628..., +628..., 0822-..., 0822 82..."
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
              />
              <WaNumberHint value={testRecipient} multiple={true} />
            </div>
            <div className="field">
              <label>Isi Pesan Uji</label>
              <textarea
                className="textarea"
                rows={3}
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button type="submit" className="btn btn-primary">
                <Send size={15} /> Uji Kirim Pesan
              </button>
              <button type="button" className="btn btn-outline" onClick={handleSendSummary}>
                Kirim Ringkasan Saldo 13 Kantong
              </button>
            </div>
            <p style={{ fontSize: 12, color: '#64748b', marginTop: 10, marginBottom: 0 }}>
              Semua pesan masuk ke <strong>Kantong Pengiriman</strong> dengan jeda & simulasi mengetik alami (sesuai jumlah huruf). Jika WA belum terkoneksi, pesan disimpan di Kantong dan otomatis terkirim saat WA terhubung kembali.
            </p>
          </form>
        </div>
      </div>

      {/* Pengaturan Notifikasi Otomatis */}
      <form className="card" onSubmit={handleSaveSettings} style={{ marginBottom: 22 }}>
        <h3 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 800 }}>Pengaturan Notifikasi & Template WhatsApp Web JS</h3>
        <div className="grid-2">
          <div className="field">
            <label>Nomor Penerima Notifikasi Keluarga (pisahkan koma/baris jika lebih dari satu)</label>
            <input
              className="input mono"
              placeholder="0822-..., +62 812..., 628987..."
              value={settings.target_numbers || ''}
              onChange={(e) => setSettings({ ...settings, target_numbers: e.target.value })}
            />
            <WaNumberHint
              value={settings.target_numbers || ''}
              multiple={true}
              emptyHint="Mendukung format 628..., +628..., 0822-..., 0822 82..., wa.me/..., atau ID grup @g.us"
            />
          </div>
          <div className="grid-2">
            <div className="field">
              <label>Tanggal Pengingat Tagihan</label>
              <input
                type="number"
                min={1}
                max={28}
                className="input mono"
                value={settings.bill_reminder_day || 20}
                onChange={(e) => setSettings({ ...settings, bill_reminder_day: Number(e.target.value) })}
              />
            </div>
            <div className="field">
              <label>Batas Saldo Menipis (%)</label>
              <input
                type="number"
                min={5}
                max={50}
                className="input mono"
                value={settings.low_balance_threshold_pct || 20}
                onChange={(e) => setSettings({ ...settings, low_balance_threshold_pct: Number(e.target.value) })}
              />
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, marginBottom: 14 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13.5 }}>
            <input
              type="checkbox"
              checked={Number(settings.is_enabled) === 1}
              onChange={(e) => setSettings({ ...settings, is_enabled: e.target.checked ? 1 : 0 })}
            />
            Aktifkan Notifikasi WA
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13.5 }}>
            <input
              type="checkbox"
              checked={Number(settings.auto_init_on_start) === 1}
              onChange={(e) => setSettings({ ...settings, auto_init_on_start: e.target.checked ? 1 : 0 })}
            />
            Otomatis Hubungkan Ulang WA Saat Server/Lokal Restart
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13.5 }}>
            <input
              type="checkbox"
              checked={Number(settings.notify_on_allocation) === 1}
              onChange={(e) => setSettings({ ...settings, notify_on_allocation: e.target.checked ? 1 : 0 })}
            />
            Kirim Otomatis Saat Input Uang Bulanan
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13.5 }}>
            <input
              type="checkbox"
              checked={Number(settings.notify_on_low_balance) === 1}
              onChange={(e) => setSettings({ ...settings, notify_on_low_balance: e.target.checked ? 1 : 0 })}
            />
            Kirim Peringatan Saat Saldo Kantong Menipis
          </label>
        </div>

        <div className="field">
          <label>Template Laporan Alokasi (Variabel: <code>{'{{period}}'}</code>, <code>{'{{source}}'}</code>, <code>{'{{total}}'}</code>, <code>{'{{breakdown}}'}</code>)</label>
          <textarea
            className="textarea mono"
            rows={5}
            value={(settings.allocation_template || '').replace(/\\n/g, '\n')}
            onChange={(e) => setSettings({ ...settings, allocation_template: e.target.value })}
          />
        </div>

        <button type="submit" className="btn btn-primary">
          <Save size={16} /> Simpan Pengaturan WhatsApp
        </button>
      </form>

      {/* Scheduler Pengingat Otomatis via WA */}
      <WaScheduleManager />

      {/* Kantong Antrean Pengiriman WA */}
      <div className="card" style={{ marginBottom: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Inbox size={18} /> Kantong Pengiriman WhatsApp (Antrean & Menunggu Koneksi)
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#64748b' }}>
              Pesan dikirim bertahap dengan jeda antrean & status mengetik sesuai panjang karakter. Pesan saat offline disimpan di sini dan terkirim otomatis begitu WA terkoneksi.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleProcessOutbox}
            disabled={waStatus.state !== 'ready' || (Number(outboxSummary.queued || 0) + Number(outboxSummary.waiting_connection || 0) === 0)}
          >
            <Play size={14} /> Kirim Antrean Sekarang
          </button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          <span className="badge badge-amber">Menunggu Koneksi: {outboxSummary.waiting_connection || 0}</span>
          <span className="badge badge-blue">Antrean: {outboxSummary.queued || 0}</span>
          <span className="badge badge-blue">Mengetik/Kirim: {(outboxSummary.typing || 0) + (outboxSummary.sending || 0)}</span>
          <span className="badge badge-green">Terkirim: {outboxSummary.sent || 0}</span>
          <span className="badge badge-red">Gagal: {outboxSummary.failed || 0}</span>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Waktu</th>
                <th>Penerima</th>
                <th>Simulasi Ketik</th>
                <th>Status</th>
                <th>Cuplikan Pesan</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {outboxItems.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: '#64748b', padding: 20 }}>
                    Kantong pengiriman WA masih kosong
                  </td>
                </tr>
              ) : (
                outboxItems.map((q) => {
                  const st = OUTBOX_STATUS_META[q.status] || OUTBOX_STATUS_META.queued;
                  const typingSec = (Number(q.typing_delay_ms || 0) / 1000).toFixed(1);
                  const queueSec = (Number(q.queue_delay_ms || 0) / 1000).toFixed(1);
                  return (
                    <tr key={q.id}>
                      <td className="mono" style={{ fontSize: 12 }}>{q.created_at}</td>
                      <td className="mono" style={{ fontSize: 12 }}>{q.recipient_display || q.recipient}</td>
                      <td style={{ fontSize: 12 }}>
                        <div>{q.char_count || 0} huruf (~{typingSec} dtk ketik)</div>
                        <div style={{ color: '#64748b', fontSize: 11 }}>Jeda antrean ~{queueSec} dtk</div>
                      </td>
                      <td>
                        <span className={`badge ${st.badge}`}>{st.text}</span>
                        {q.last_error && (
                          <div style={{ fontSize: 11, color: '#64748b', marginTop: 4, maxWidth: 210 }}>
                            {q.last_error}
                          </div>
                        )}
                      </td>
                      <td style={{ maxWidth: 320, whiteSpace: 'pre-wrap', fontSize: 12.5 }}>{q.message_body}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {['failed', 'waiting_connection'].includes(q.status) && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => handleRetryOutbox(q.id)}
                              title="Antrekan / kirim ulang"
                            >
                              <RotateCcw size={13} /> Kirim Ulang
                            </button>
                          )}
                          {!['typing', 'sending'].includes(q.status) && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              style={{ color: '#be123c' }}
                              onClick={() => handleDeleteOutbox(q.id)}
                              title="Hapus dari kantong"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Log Pengiriman WA */}
      <div className="card">
        <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 800 }}>Log Pengiriman WhatsApp Web JS</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Waktu</th>
                <th>Penerima</th>
                <th>Tipe</th>
                <th>Status</th>
                <th>Cuplikan Pesan</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', color: '#64748b', padding: 20 }}>
                    Belum ada riwayat pengiriman WhatsApp
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id}>
                    <td className="mono" style={{ fontSize: 12 }}>{l.created_at}</td>
                    <td className="mono" style={{ fontSize: 12 }}>{l.recipient}</td>
                    <td><span className="badge badge-slate">{l.message_type}</span></td>
                    <td>
                      <span
                        className={`badge ${
                          l.status === 'sent' ? 'badge-green' : l.status === 'simulated' ? 'badge-amber' : 'badge-red'
                        }`}
                      >
                        {l.status}
                      </span>
                    </td>
                    <td style={{ maxWidth: 420, whiteSpace: 'pre-wrap', fontSize: 12.5 }}>{l.message_body}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
