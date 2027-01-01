import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { WalletCards, Lock, User, AlertCircle, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import PwaInstallButton from '../components/PwaInstallButton';

export default function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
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
      await login(username, password);
      navigate('/');
    } catch (err) {
      setError(err.message || 'Gagal login');
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemo(role) {
    if (role === 'admin') {
      setUsername('admin');
      setPassword('admin123');
    } else {
      setUsername('user');
      setPassword('user123');
    }
  }

  const isLocalhost =
    import.meta.env.DEV ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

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
      <div className="card" style={{ width: '100%', maxWidth: 440, padding: '30px 28px', borderRadius: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
          <div className="brand-icon" style={{ width: 46, height: 46 }}>
            <WalletCards size={24} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Sistem Keuangan Kantong</h1>
            <p style={{ margin: '2px 0 0', fontSize: 13, color: '#64748b' }}>
              Masuk ke ruang keuangan pribadi Anda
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
          <div className="field">
            <label>Username</label>
            <div style={{ position: 'relative' }}>
              <User size={16} style={{ position: 'absolute', left: 12, top: 11, color: '#94a3b8' }} />
              <input
                className="input"
                style={{ paddingLeft: 36 }}
                placeholder="Masukkan username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="field">
            <label>Password</label>
            <div style={{ position: 'relative' }}>
              <Lock size={16} style={{ position: 'absolute', left: 12, top: 11, color: '#94a3b8' }} />
              <input
                type="password"
                className="input"
                style={{ paddingLeft: 36 }}
                placeholder="Masukkan password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%', padding: '11px 16px' }} disabled={submitting}>
            {submitting ? 'Memproses...' : 'Masuk ke Sistem'}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: 14, display: 'grid', gap: 8 }}>
          <Link to="/register" className="btn btn-outline" style={{ width: '100%' }}>
            <UserPlus size={16} /> Belum punya akun? Daftar & Atur Kantong Sendiri
          </Link>
          <PwaInstallButton />
        </div>

        {isLocalhost && (
          <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#64748b', marginBottom: 8 }}>
              AKUN UJI LOCALHOST (KLIK UNTUK ISI OTOMATIS)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => fillDemo('admin')}>
                Admin (admin / admin123)
              </button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => fillDemo('user')}>
                User (user / user123)
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
