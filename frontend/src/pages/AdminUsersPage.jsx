import React, { useEffect, useState } from 'react';
import { UserPlus, Shield, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiRequest } from '../lib/api';
import WaNumberHint from '../components/WaNumberHint';

export default function AdminUsersPage() {
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState({
    username: '',
    full_name: '',
    email: '',
    phone_wa: '',
    role: 'user',
    password: '',
    starter_template: 'family_13',
  });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function loadUsers() {
    const res = await apiRequest('/users');
    setUsers(res.users || []);
  }

  useEffect(() => {
    loadUsers().catch((e) => setError(e.message));
  }, []);

  async function handleCreateUser(e) {
    e.preventDefault();
    setMessage('');
    setError('');
    try {
      const res = await apiRequest('/users', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setMessage(res.message);
      setForm({ username: '', full_name: '', email: '', phone_wa: '', role: 'user', password: '' });
      await loadUsers();
    } catch (err) {
      setError(err.message);
    }
  }

  async function toggleActive(u) {
    setMessage('');
    setError('');
    try {
      await apiRequest(`/users/${u.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: Number(u.is_active) === 1 ? 0 : 1 }),
      });
      setMessage(`Status akun ${u.username} diperbarui`);
      await loadUsers();
    } catch (err) {
      setError(err.message);
    }
  }

  async function toggleRole(u) {
    setMessage('');
    setError('');
    try {
      const nextRole = u.role === 'admin' ? 'user' : 'admin';
      await apiRequest(`/users/${u.id}`, {
        method: 'PUT',
        body: JSON.stringify({ role: nextRole }),
      });
      setMessage(`Role ${u.username} diubah menjadi ${nextRole}`);
      await loadUsers();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Manajemen Pengguna (Admin & User Biasa)</h1>
          <p className="page-subtitle">
            Tambah akun anggota keluarga, atur hak akses admin/user biasa, dan kelola nomor WhatsApp penerima laporan.
          </p>
        </div>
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

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <form className="card" onSubmit={handleCreateUser}>
          <h3 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
            <UserPlus size={17} /> Tambah Pengguna Baru
          </h3>
          <div className="grid-2">
            <div className="field">
              <label>Username</label>
              <input className="input" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required />
            </div>
            <div className="field">
              <label>Nama Lengkap</label>
              <input className="input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required />
            </div>
          </div>
          <div className="grid-2">
            <div className="field">
              <label>Email</label>
              <input type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div className="field">
              <label>No. WhatsApp</label>
              <input
                className="input mono"
                placeholder="628..., +628..., 0822-..., 0822 82..."
                value={form.phone_wa}
                onChange={(e) => setForm({ ...form, phone_wa: e.target.value })}
              />
              <WaNumberHint value={form.phone_wa} />
            </div>
          </div>
          <div className="grid-2">
            <div className="field">
              <label>Hak Akses (Role)</label>
              <select className="select" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                <option value="user">User Biasa (Catat & Lihat)</option>
                <option value="admin">Admin (Penuh + Web JS)</option>
              </select>
            </div>
            <div className="field">
              <label>Password Awal</label>
              <input type="password" className="input" minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
            </div>
          </div>
          <div className="field">
            <label>Template Kantong Awal User Baru</label>
            <select className="select" value={form.starter_template} onChange={(e) => setForm({ ...form, starter_template: e.target.value })}>
              <option value="family_13">Template Keluarga (4 Rekening · 13 Kantong)</option>
              <option value="simple_3">Template Minimalis (3 Kantong)</option>
              <option value="empty">Kosong (Susun Sendiri)</option>
            </select>
          </div>
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
            Buat Akun Pengguna
          </button>
        </form>

        <div className="card">
          <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Shield size={17} /> Daftar Akun Terdaftar
          </h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>WA</th>
                  <th>Status</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{u.full_name}</div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>@{u.username}</div>
                    </td>
                    <td>
                      <span className={`badge ${u.role === 'admin' ? 'badge-green' : 'badge-blue'}`}>{u.role}</span>
                    </td>
                    <td className="mono" style={{ fontSize: 12 }}>{u.phone_wa || '-'}</td>
                    <td>
                      <span className={`badge ${Number(u.is_active) === 1 ? 'badge-green' : 'badge-red'}`}>
                        {Number(u.is_active) === 1 ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => toggleRole(u)}>
                          Ubah Role
                        </button>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => toggleActive(u)}>
                          {Number(u.is_active) === 1 ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
