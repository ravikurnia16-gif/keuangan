import React, { useEffect, useState } from 'react';
import { Clock, Play, Plus, Trash2, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiRequest } from '../lib/api';
import WaNumberHint from '../components/WaNumberHint';

const TYPE_LABELS = {
  bill_due: 'Tagihan Jatuh Tempo',
  weekly_kitchen: 'Rekap Belanja Mingguan',
  monthly_salary: 'Pengingat Input Gaji',
  custom: 'Pengingat Custom',
};

const WEEKDAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export default function WaScheduleManager() {
  const [schedules, setSchedules] = useState([]);
  const [form, setForm] = useState({
    title: '',
    schedule_type: 'bill_due',
    recipient_phone: '',
    run_day: '',
    run_hour: 8,
    run_minute: 0,
    days_before_due: 3,
    custom_message: '',
  });
  const [previewMsg, setPreviewMsg] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [runningId, setRunningId] = useState(null);

  async function loadSchedules() {
    const res = await apiRequest('/schedules');
    setSchedules(res.schedules || []);
  }

  useEffect(() => {
    loadSchedules().catch((e) => setError(e.message));
  }, []);

  async function handleCreate(e) {
    e.preventDefault();
    setMessage('');
    setError('');
    try {
      const payload = {
        ...form,
        run_day: form.run_day === '' ? null : Number(form.run_day),
      };
      const res = await apiRequest('/schedules', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setMessage(res.message);
      setForm({
        title: '',
        schedule_type: 'bill_due',
        recipient_phone: '',
        run_day: '',
        run_hour: 8,
        run_minute: 0,
        days_before_due: 3,
        custom_message: '',
      });
      await loadSchedules();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleToggleActive(sched) {
    setMessage('');
    setError('');
    try {
      await apiRequest(`/schedules/${sched.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: Number(sched.is_active) === 1 ? 0 : 1 }),
      });
      await loadSchedules();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(id) {
    if (!window.confirm('Hapus jadwal pengingat ini?')) return;
    setMessage('');
    setError('');
    try {
      const res = await apiRequest(`/schedules/${id}`, { method: 'DELETE' });
      setMessage(res.message);
      await loadSchedules();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRunNow(sched) {
    setMessage('');
    setError('');
    setPreviewMsg('');
    setRunningId(sched.id);
    try {
      const res = await apiRequest(`/schedules/${sched.id}/run-now`, { method: 'POST' });
      setMessage(res.message);
      if (res.result?.message) {
        setPreviewMsg(res.result.message);
      }
      await loadSchedules();
    } catch (err) {
      setError(err.message);
    } finally {
      setRunningId(null);
    }
  }

  function formatScheduleRule(s) {
    const hh = String(s.run_hour ?? 8).padStart(2, '0');
    const mm = String(s.run_minute ?? 0).padStart(2, '0');
    if (s.schedule_type === 'bill_due') {
      return `Cek tiap hari ${hh}:${mm} WIB (H-${s.days_before_due ?? 3} jatuh tempo)`;
    }
    if (s.schedule_type === 'weekly_kitchen') {
      const dayName = WEEKDAYS[Number(s.run_day ?? 0)] || 'Minggu';
      return `Tiap ${dayName} pukul ${hh}:${mm} WIB`;
    }
    if (s.schedule_type === 'monthly_salary') {
      return `Tiap tgl ${s.run_day || 1} pukul ${hh}:${mm} WIB`;
    }
    return s.run_day ? `Tiap tgl ${s.run_day} pukul ${hh}:${mm} WIB` : `Tiap hari pukul ${hh}:${mm} WIB`;
  }

  return (
    <div className="card" style={{ marginBottom: 22 }}>
      <div style={{ marginBottom: 14 }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Clock size={18} /> Scheduler Pengingat Otomatis via WhatsApp (WIB)
        </h3>
        <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#64748b' }}>
          Sistem mengecek jadwal setiap menit (WIB). Pengingat masuk ke Kantong Pengiriman terlebih dahulu dengan jeda mengetik alami, dan otomatis terkirim saat WhatsApp terkoneksi.
        </p>
      </div>

      {message && (
        <div className="alert alert-success">
          <CheckCircle2 size={17} /> <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="alert alert-error">
          <AlertCircle size={17} /> <span>{error}</span>
        </div>
      )}
      {previewMsg && (
        <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 10, padding: 12, marginBottom: 14 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b', marginBottom: 4 }}>PRATINJAU PESAN TERKIRIM:</div>
          <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 13 }}>{previewMsg}</pre>
        </div>
      )}

      <div className="table-wrap" style={{ marginBottom: 18 }}>
        <table>
          <thead>
            <tr>
              <th>Judul Pengingat</th>
              <th>Jenis</th>
              <th>Jadwal (WIB)</th>
              <th>Tujuan WA</th>
              <th>Terakhir Jalan</th>
              <th>Status</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {schedules.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', color: '#64748b', padding: 18 }}>
                  Belum ada jadwal pengingat otomatis
                </td>
              </tr>
            ) : (
              schedules.map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.title}</strong></td>
                  <td><span className="badge badge-blue">{TYPE_LABELS[s.schedule_type] || s.schedule_type}</span></td>
                  <td style={{ fontSize: 12.5 }}>{formatScheduleRule(s)}</td>
                  <td className="mono" style={{ fontSize: 12 }}>{s.recipient_phone || 'WA Profil / Default'}</td>
                  <td style={{ fontSize: 12 }}>
                    {s.last_run_date ? `${s.last_run_date} (${s.last_status || '-'})` : 'Belum pernah'}
                  </td>
                  <td>
                    <button
                      type="button"
                      className={`badge ${Number(s.is_active) === 1 ? 'badge-green' : 'badge-red'}`}
                      style={{ border: 'none', cursor: 'pointer' }}
                      onClick={() => handleToggleActive(s)}
                    >
                      {Number(s.is_active) === 1 ? 'Aktif' : 'Nonaktif'}
                    </button>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => handleRunNow(s)}
                        disabled={runningId === s.id}
                        title="Jalankan & kirim uji sekarang"
                      >
                        <Play size={13} /> {runningId === s.id ? 'Mengirim...' : 'Uji Sekarang'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ color: '#be123c' }}
                        onClick={() => handleDelete(s.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Form Tambah Jadwal Baru */}
      <form onSubmit={handleCreate} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 14 }}>
        <h4 style={{ margin: '0 0 10px', fontSize: 14.5, fontWeight: 800 }}>Tambah Jadwal Pengingat Baru</h4>
        <div className="grid-4">
          <div className="field">
            <label>Judul Pengingat</label>
            <input
              className="input"
              placeholder="Misal: Pengingat Pajak Motor"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              required
            />
          </div>
          <div className="field">
            <label>Jenis Pengingat</label>
            <select
              className="select"
              value={form.schedule_type}
              onChange={(e) => setForm({ ...form, schedule_type: e.target.value, run_day: '' })}
            >
              <option value="bill_due">Tagihan Jatuh Tempo</option>
              <option value="weekly_kitchen">Rekap Belanja Mingguan</option>
              <option value="monthly_salary">Pengingat Input Gaji Bulanan</option>
              <option value="custom">Pesan Pengingat Custom</option>
            </select>
          </div>
          <div className="field">
            <label>No. WA Tujuan (opsional)</label>
            <input
              className="input mono"
              placeholder="628..., +628..., 0822-... (kosong = WA Profil)"
              value={form.recipient_phone}
              onChange={(e) => setForm({ ...form, recipient_phone: e.target.value })}
            />
            <WaNumberHint value={form.recipient_phone} multiple={true} />
          </div>
          <div className="grid-2">
            <div className="field">
              <label>Jam (WIB)</label>
              <input
                type="number"
                min={0}
                max={23}
                className="input mono"
                value={form.run_hour}
                onChange={(e) => setForm({ ...form, run_hour: Number(e.target.value) })}
                required
              />
            </div>
            <div className="field">
              <label>Menit</label>
              <input
                type="number"
                min={0}
                max={59}
                className="input mono"
                value={form.run_minute}
                onChange={(e) => setForm({ ...form, run_minute: Number(e.target.value) })}
                required
              />
            </div>
          </div>
        </div>

        <div className="grid-3">
          {form.schedule_type === 'bill_due' && (
            <div className="field">
              <label>Ingatkan Berapa Hari Sebelum Jatuh Tempo (H-N)</label>
              <input
                type="number"
                min={0}
                max={15}
                className="input mono"
                value={form.days_before_due}
                onChange={(e) => setForm({ ...form, days_before_due: Number(e.target.value) })}
              />
            </div>
          )}

          {form.schedule_type === 'weekly_kitchen' && (
            <div className="field">
              <label>Hari Kirim Mingguan</label>
              <select className="select" value={form.run_day === '' ? '0' : form.run_day} onChange={(e) => setForm({ ...form, run_day: e.target.value })}>
                {WEEKDAYS.map((name, idx) => (
                  <option key={idx} value={idx}>{name}</option>
                ))}
              </select>
            </div>
          )}

          {(form.schedule_type === 'monthly_salary' || form.schedule_type === 'custom') && (
            <div className="field">
              <label>{form.schedule_type === 'monthly_salary' ? 'Tanggal Pengingat (1–28)' : 'Tanggal (kosong = tiap hari)'}</label>
              <input
                type="number"
                min={1}
                max={31}
                className="input mono"
                placeholder={form.schedule_type === 'monthly_salary' ? '1' : 'Kosong = harian'}
                value={form.run_day}
                onChange={(e) => setForm({ ...form, run_day: e.target.value })}
              />
            </div>
          )}

          {form.schedule_type === 'custom' && (
            <div className="field col-span-2">
              <label>Isi Pesan WhatsApp Custom</label>
              <input
                className="input"
                placeholder="Contoh: Jangan lupa cek saldo Tabungan Pendidikan Anak!"
                value={form.custom_message}
                onChange={(e) => setForm({ ...form, custom_message: e.target.value })}
                required
              />
            </div>
          )}
        </div>

        <button type="submit" className="btn btn-primary btn-sm">
          <Plus size={15} /> Tambah Jadwal Pengingat
        </button>
      </form>
    </div>
  );
}
