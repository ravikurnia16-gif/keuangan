import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { WalletCards, AlertCircle, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import WaNumberHint from '../components/WaNumberHint';

const STARTER_OPTIONS = [
  {
    id: 'family_13',
    title: 'Template Keluarga Lengkap (13 Kantong)',
    desc: '4 rekening + 13 kantong (Operasional, Pendidikan, Aset Tahunan, Darurat). Dapat diubah/ditambah kapan saja.',
  },
  {
    id: 'simple_3',
    title: 'Template Minimalis (3 Kantong)',
    desc: 'Kebutuhan Pokok, Tabungan, dan Dana Darurat — cocok untuk pengelolaan cepat.',
  },
  {
    id: 'empty',
    title: 'Mulai Dari Nol (1 Rekening Utama)',
    desc: 'Susun sendiri seluruh rekening, kantong, sub-kantong, dan anggaran Anda di menu Pengaturan.',
  },
];

export default function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    username: '',
    full_name: '',
    email: '',
    phone_wa: '',
    password: '',
    starter_template: 'family_13',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to="/" replace />;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await register(form);
      navigate('/pengaturan');
    } catch (err) {
      setError(err.message || 'Gagal mendaftar');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: 20,
        background: 'linear-gradient(135deg, #0f172a 0%, #134e4a 55%, #0f766e 100%)',
      }}
    >
      <div className="card" style={{ width: '100%', maxWidth: 540, padding: '28px', borderRadius: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}>
          <div className="brand-icon" style={{ width: 44, height: 44 }}>
            <WalletCards size={22} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Daftar Akun Baru</h1>
            <p style={{ margin: '2px 0 0', fontSize: 13, color: '#64748b' }}>
              Setiap akun memiliki ruang kantong & pengaturan anggaran terpisah
            </p>
          </div>
        </div>

        {error && (
          <div className="alert alert-error">
            <AlertCircle size={17} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="grid-2">
            <div className="field">
              <label>Username (huruf kecil / angka)</label>
              <input
                className="input"
                placeholder="Contoh: budi123"
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })}
                required
              />
            </div>
            <div className="field">
              <label>Nama Lengkap</label>
              <input
                className="input"
                placeholder="Nama Anda"
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="grid-2">
            <div className="field">
              <label>No. WhatsApp (Opsional)</label>
              <input
                className="input mono"
                placeholder="628..., +628..., 0822-..., 0822 82..."
                value={form.phone_wa}
                onChange={(e) => setForm({ ...form, phone_wa: e.target.value })}
              />
              <WaNumberHint
                value={form.phone_wa}
                emptyHint="Bisa isi 628..., +628..., 0822-..., atau 0822 82..."
              />
            </div>
            <div className="field">
              <label>Password (min. 6 karakter)</label>
              <input
                type="password"
                className="input"
                minLength={6}
                placeholder="Minimal 6 karakter"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="field">
            <label>Pilih Skema Kantong Awal</label>
            <div style={{ display: 'grid', gap: 8 }}>
              {STARTER_OPTIONS.map((opt) => {
                const selected = form.starter_template === opt.id;
                return (
                  <div
                    key={opt.id}
                    onClick={() => setForm({ ...form, starter_template: opt.id })}
                    style={{
                      border: selected ? '2px solid #0f766e' : '1px solid #cbd5e1',
                      background: selected ? '#f0fdfa' : '#fff',
                      borderRadius: 11,
                      padding: '10px 12px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                    }}
                  >
                    <CheckCircle2 size={18} color={selected ? '#0f766e' : '#cbd5e1'} style={{ marginTop: 2, flexShrink: 0 }} />
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13.5 }}>{opt.title}</div>
                      <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{opt.desc}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%', padding: '11px 16px' }} disabled={submitting}>
            {submitting ? 'Membuat Ruang Keuangan...' : 'Daftar & Masuk Sekarang'}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: 14 }}>
          <Link to="/login" style={{ fontSize: 13.5, color: '#0f766e', fontWeight: 600, textDecoration: 'none' }}>
            <ArrowLeft size={14} style={{ verticalAlign: 'middle' }} /> Sudah punya akun? Kembali ke Login
          </Link>
        </div>
      </div>
    </div>
  );
}
