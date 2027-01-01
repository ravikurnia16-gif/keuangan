import React, { useEffect, useMemo, useState } from 'react';
import WaNumberHint from '../components/WaNumberHint';
import {
  Save,
  Plus,
  Download,
  RotateCcw,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Landmark,
  Layers,
  Trash2,
  Pencil,
  UserCheck,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatRupiah } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import WaScheduleManager from '../components/WaScheduleManager';

export default function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const [pockets, setPockets] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [bills, setBills] = useState([]);
  const [settings, setSettings] = useState({});

  // Profil & Password
  const [profile, setProfile] = useState({
    full_name: user?.full_name || '',
    email: user?.email || '',
    phone_wa: user?.phone_wa || '',
  });
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Account Add/Edit
  const [showAccForm, setShowAccForm] = useState(false);
  const [editingAcc, setEditingAcc] = useState(null);
  const [accForm, setAccForm] = useState({
    code: '',
    name: '',
    bank_label: '',
    color: '#0f766e',
    description: '',
    sort_order: 10,
  });

  // Bulk Edit Anggaran
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkValues, setBulkValues] = useState({});

  // Single Pocket Edit & Create (Kantong / Sub-Kantong)
  const [editingPocket, setEditingPocket] = useState(null);
  const [createType, setCreateType] = useState('pocket'); // 'pocket' | 'sub'
  const [newPocket, setNewPocket] = useState({
    account_id: '',
    parent_pocket_id: '',
    code: '',
    category_group: '',
    name: '',
    description: '',
    monthly_allocation: 0,
    target_amount: '',
    target_period_label: '',
    weekly_budget: '',
    priority: 20,
    is_surplus_target: 0,
  });

  // Bill Items
  const [newBill, setNewBill] = useState({ pocket_id: '', name: '', estimated_amount: '', due_day: 15, notes: '' });

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function loadAll() {
    try {
      const [pRes, aRes, sRes, bRes] = await Promise.all([
        apiRequest('/pockets?include_inactive=true'),
        apiRequest('/pockets/accounts'),
        apiRequest('/settings'),
        apiRequest('/pockets/bills'),
      ]);
      const pList = pRes.pockets || [];
      const aList = aRes.accounts || [];
      setPockets(pList);
      setAccounts(aList);
      setSettings(sRes.settings || {});
      setBills(bRes.bills || []);

      const initBulk = {};
      for (const p of pList) {
        initBulk[p.id] = {
          monthly_allocation: Number(p.monthly_allocation || 0),
          priority: Number(p.priority || 10),
          is_active: Number(p.is_active),
        };
      }
      setBulkValues(initBulk);

      if (aList.length > 0 && !newPocket.account_id) {
        setNewPocket((prev) => ({
          ...prev,
          account_id: String(aList[0].id),
          category_group: pList[0]?.category_group || aList[0].name,
        }));
      }
      if (pList.length > 0 && !newBill.pocket_id) {
        setNewBill((prev) => ({ ...prev, pocket_id: String(pList[0].id) }));
      }
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (user) {
      setProfile({
        full_name: user.full_name || '',
        email: user.email || '',
        phone_wa: user.phone_wa || '',
      });
    }
  }, [user]);

  const topLevelPockets = useMemo(() => pockets.filter((p) => !p.parent_pocket_id), [pockets]);

  const hierarchicalRows = useMemo(() => {
    const childrenByParent = new Map();
    for (const p of pockets) {
      if (p.parent_pocket_id) {
        const pid = Number(p.parent_pocket_id);
        if (!childrenByParent.has(pid)) childrenByParent.set(pid, []);
        childrenByParent.get(pid).push(p);
      }
    }
    const ordered = [];
    for (const parent of topLevelPockets) {
      const children = childrenByParent.get(Number(parent.id)) || [];
      const activeChildSum = children
        .filter((c) => Number(c.is_active) === 1)
        .reduce((s, c) => s + Number(c.monthly_allocation || 0), 0);
      ordered.push({ ...parent, is_child: false, children_sum: activeChildSum });
      for (const child of children) {
        ordered.push({ ...child, is_child: true });
      }
    }
    return ordered;
  }, [pockets, topLevelPockets]);

  const groupSuggestions = useMemo(() => {
    const set = new Set();
    for (const p of pockets) {
      if (p.category_group) set.add(p.category_group);
    }
    for (const a of accounts) {
      if (a.name) set.add(a.name);
    }
    return [...set];
  }, [pockets, accounts]);

  const totalConfigured = useMemo(
    () =>
      pockets
        .filter((p) => Number(p.is_active) === 1 && !p.has_children)
        .reduce((s, p) => s + Number(p.monthly_allocation || 0), 0),
    [pockets]
  );

  const bulkTotal = useMemo(
    () =>
      pockets
        .filter((p) => !p.has_children && Number(bulkValues[p.id]?.is_active ?? p.is_active) === 1)
        .reduce((s, p) => s + Math.round(Number(bulkValues[p.id]?.monthly_allocation ?? p.monthly_allocation ?? 0)), 0),
    [pockets, bulkValues]
  );

  async function handleSaveProfile(e) {
    e.preventDefault();
    setMessage('');
    setError('');
    try {
      const res = await apiRequest('/auth/profile', {
        method: 'PUT',
        body: JSON.stringify(profile),
      });
      await refreshUser();
      setMessage(res.message);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    setMessage('');
    setError('');
    try {
      const res = await apiRequest('/auth/password', {
        method: 'PUT',
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      });
      setMessage(res.message);
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSaveAppSettings(e) {
    e.preventDefault();
    setMessage('');
    setError('');
    try {
      const res = await apiRequest('/settings', {
        method: 'PUT',
        body: JSON.stringify({ settings }),
      });
      setMessage(res.message);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSaveAccount(e) {
    e.preventDefault();
    setMessage('');
    setError('');
    try {
      if (editingAcc) {
        const res = await apiRequest(`/pockets/accounts/${editingAcc.id}`, {
          method: 'PUT',
          body: JSON.stringify(editingAcc),
        });
        setMessage(res.message);
        setEditingAcc(null);
      } else {
        const res = await apiRequest('/pockets/accounts', {
          method: 'POST',
          body: JSON.stringify(accForm),
        });
        setMessage(res.message);
        setAccForm({ code: '', name: '', bank_label: '', color: '#0f766e', description: '', sort_order: 10 });
        setShowAccForm(false);
      }
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteAccount(accId) {
    if (!window.confirm('Hapus rekening ini?')) return;
    setMessage('');
    setError('');
    try {
      const res = await apiRequest(`/pockets/accounts/${accId}`, { method: 'DELETE' });
      setMessage(res.message);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSaveBulk() {
    setMessage('');
    setError('');
    try {
      const items = pockets
        .filter((p) => !p.has_children)
        .map((p) => ({
          id: p.id,
          monthly_allocation: Math.round(Number(bulkValues[p.id]?.monthly_allocation ?? p.monthly_allocation ?? 0)),
          priority: Number(bulkValues[p.id]?.priority ?? p.priority ?? 10),
          is_active: Number(bulkValues[p.id]?.is_active ?? p.is_active),
        }));
      const res = await apiRequest('/pockets/bulk', {
        method: 'PUT',
        body: JSON.stringify({ items }),
      });
      setMessage(res.message);
      setBulkMode(false);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleUpdatePocket(e) {
    e.preventDefault();
    if (!editingPocket) return;
    setMessage('');
    setError('');
    try {
      const res = await apiRequest(`/pockets/${editingPocket.id}`, {
        method: 'PUT',
        body: JSON.stringify(editingPocket),
      });
      setMessage(res.message);
      setEditingPocket(null);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeletePocket(p) {
    if (!window.confirm(`Hapus / nonaktifkan kantong "${p.code} ${p.name}"?`)) return;
    setMessage('');
    setError('');
    try {
      const res = await apiRequest(`/pockets/${p.id}`, { method: 'DELETE' });
      setMessage(res.message);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  function startCreateSubPocket(parent) {
    const existingChildren = pockets.filter((p) => Number(p.parent_pocket_id) === Number(parent.id));
    const suggestedCode = `${parent.code}.${existingChildren.length + 1}`;
    setCreateType('sub');
    setNewPocket((prev) => ({
      ...prev,
      parent_pocket_id: String(parent.id),
      account_id: String(parent.account_id),
      category_group: parent.category_group,
      code: suggestedCode,
      name: '',
      description: '',
      monthly_allocation: 0,
      priority: parent.priority || 10,
    }));
    const el = document.getElementById('form-create-pocket');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  }

  async function handleCreatePocket(e) {
    e.preventDefault();
    setMessage('');
    setError('');
    try {
      const payload = {
        ...newPocket,
        parent_pocket_id: createType === 'sub' && newPocket.parent_pocket_id ? Number(newPocket.parent_pocket_id) : null,
      };
      const res = await apiRequest('/pockets', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setMessage(res.message);
      setNewPocket((prev) => ({
        ...prev,
        code: '',
        name: '',
        description: '',
        monthly_allocation: 0,
        target_amount: '',
        weekly_budget: '',
      }));
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCreateBill(e) {
    e.preventDefault();
    setMessage('');
    setError('');
    try {
      const res = await apiRequest('/pockets/bills', {
        method: 'POST',
        body: JSON.stringify(newBill),
      });
      setMessage(res.message);
      setNewBill((prev) => ({ ...prev, name: '', estimated_amount: '', notes: '' }));
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteBill(id) {
    try {
      const res = await apiRequest(`/pockets/bills/${id}`, { method: 'DELETE' });
      setMessage(res.message);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleExportBackup() {
    try {
      const res = await apiRequest('/settings/export');
      const blob = new Blob([JSON.stringify(res, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup-keuangan-${user?.username}-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleResetDemo() {
    if (!window.confirm('Yakin hapus seluruh transaksi Anda dan kembalikan saldo kantong ke Rp0? Konfigurasi rekening, kantong, & sub-kantong tetap tersimpan.')) {
      return;
    }
    try {
      const res = await apiRequest('/transactions/reset-demo', { method: 'POST' });
      setMessage(res.message);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Pengaturan Ruang Keuangan Anda</h1>
          <p className="page-subtitle">
            Sesuaikan rekening, kantong, sub-kantong, dan anggaran bulanan Anda sendiri sesuai kebutuhan masing-masing.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-outline" onClick={handleExportBackup}>
            <Download size={16} /> Export Backup JSON
          </button>
          <button type="button" className="btn btn-danger" onClick={handleResetDemo}>
            <RotateCcw size={16} /> Reset Saldo & Transaksi (Rp0)
          </button>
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

      {/* Profil & Pengaturan Umum */}
      <div className="grid-3" style={{ alignItems: 'start', marginBottom: 22 }}>
        <form className="card" onSubmit={handleSaveProfile}>
          <h3 style={{ margin: '0 0 12px', fontSize: 15.5, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 7 }}>
            <UserCheck size={17} /> Profil Akun (@{user?.username})
          </h3>
          <div className="field">
            <label>Nama Lengkap</label>
            <input className="input" value={profile.full_name} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} required />
          </div>
          <div className="field">
            <label>No. WhatsApp Pribadi</label>
            <input className="input mono" placeholder="628..., +628..., 0822-..., 0822 82..." value={profile.phone_wa} onChange={(e) => setProfile({ ...profile, phone_wa: e.target.value })} />
            <WaNumberHint value={profile.phone_wa} emptyHint="Mendukung 628..., +628..., 0822-..., 0822 82..., wa.me/..." />
          </div>
          <div className="field">
            <label>Email</label>
            <input type="email" className="input" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} />
          </div>
          <button type="submit" className="btn btn-primary btn-sm">Simpan Profil</button>
        </form>

        <form className="card" onSubmit={handleChangePassword}>
          <h3 style={{ margin: '0 0 12px', fontSize: 15.5, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 7 }}>
            <KeyRound size={17} /> Ganti Password
          </h3>
          <div className="field">
            <label>Password Saat Ini</label>
            <input type="password" className="input" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
          </div>
          <div className="field">
            <label>Password Baru (Min. 6 karakter)</label>
            <input type="password" className="input" minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
          </div>
          <button type="submit" className="btn btn-primary btn-sm">Perbarui Password</button>
        </form>

        <form className="card" onSubmit={handleSaveAppSettings}>
          <h3 style={{ margin: '0 0 12px', fontSize: 15.5, fontWeight: 800 }}>Preferensi Pembagian Otomatis</h3>
          <div className="field">
            <label>Nama Ruang Keuangan</label>
            <input className="input" value={settings.family_name || ''} onChange={(e) => setSettings({ ...settings, family_name: e.target.value })} />
          </div>
          <div className="field">
            <label>Pemasukan Bulanan Standar (Rp)</label>
            <input type="number" className="input mono" value={settings.default_monthly_income || 0} onChange={(e) => setSettings({ ...settings, default_monthly_income: e.target.value })} />
          </div>
          <div className="grid-2">
            <div className="field">
              <label>Mode Auto-Split</label>
              <select className="select" value={settings.default_split_mode || 'fixed_surplus'} onChange={(e) => setSettings({ ...settings, default_split_mode: e.target.value })}>
                <option value="fixed_surplus">Tetap + Sisa</option>
                <option value="proportional">Proporsional (%)</option>
              </select>
            </div>
            <div className="field">
              <label>Alert Menipis (%)</label>
              <input type="number" className="input mono" value={settings.low_balance_alert_pct || 20} onChange={(e) => setSettings({ ...settings, low_balance_alert_pct: e.target.value })} />
            </div>
          </div>
          <button type="submit" className="btn btn-primary btn-sm">
            <Save size={15} /> Simpan Preferensi
          </button>
        </form>
      </div>

      {/* Kelola Kantong Utama (1, 2, 3, 4) & Rekening Penyimpanan */}
      <div className="card" style={{ marginBottom: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Landmark size={18} /> Kantong Utama (1, 2, 3, 4) & Rekening Bank
            </h3>
            <p style={{ margin: '3px 0 0', fontSize: 12.5, color: '#64748b' }}>
              Kelola kelompok kantong utama (misal 1. Dana Operasional, 2. Pendidikan, 3. Tahunan, 4. Darurat) beserta rekening bank/dompet penyimpanannya.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              setEditingAcc(null);
              setShowAccForm(!showAccForm);
            }}
          >
            <Plus size={15} /> Tambah Kantong Utama
          </button>
        </div>

        {(showAccForm || editingAcc) && (
          <form
            onSubmit={handleSaveAccount}
            style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 12, padding: 14, marginBottom: 16 }}
          >
            <h4 style={{ margin: '0 0 10px' }}>{editingAcc ? `Edit Rekening: ${editingAcc.name}` : 'Tambah Rekening Baru'}</h4>
            <div className="grid-4">
              {!editingAcc && (
                <div className="field">
                  <label>Kode Rekening</label>
                  <input className="input" placeholder="Misal: ACC-BCA" value={accForm.code} onChange={(e) => setAccForm({ ...accForm, code: e.target.value })} required />
                </div>
              )}
              <div className="field">
                <label>Nama Rekening / Kelompok</label>
                <input
                  className="input"
                  placeholder="Misal: Tabungan BCA Operasional"
                  value={editingAcc ? editingAcc.name : accForm.name}
                  onChange={(e) =>
                    editingAcc ? setEditingAcc({ ...editingAcc, name: e.target.value }) : setAccForm({ ...accForm, name: e.target.value })
                  }
                  required
                />
              </div>
              <div className="field">
                <label>Label Singkat Bank/Dompet</label>
                <input
                  className="input"
                  placeholder="Misal: BCA / GoPay"
                  value={editingAcc ? editingAcc.bank_label : accForm.bank_label}
                  onChange={(e) =>
                    editingAcc ? setEditingAcc({ ...editingAcc, bank_label: e.target.value }) : setAccForm({ ...accForm, bank_label: e.target.value })
                  }
                  required
                />
              </div>
              <div className="field">
                <label>Warna Kartu</label>
                <input
                  type="color"
                  className="input"
                  style={{ height: 39, padding: 4 }}
                  value={editingAcc ? editingAcc.color : accForm.color}
                  onChange={(e) =>
                    editingAcc ? setEditingAcc({ ...editingAcc, color: e.target.value }) : setAccForm({ ...accForm, color: e.target.value })
                  }
                />
              </div>
            </div>
            <div className="field">
              <label>Keterangan</label>
              <input
                className="input"
                value={editingAcc ? editingAcc.description || '' : accForm.description}
                onChange={(e) =>
                  editingAcc ? setEditingAcc({ ...editingAcc, description: e.target.value }) : setAccForm({ ...accForm, description: e.target.value })
                }
              />
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn btn-primary btn-sm">Simpan Rekening</button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setEditingAcc(null);
                  setShowAccForm(false);
                }}
              >
                Batal
              </button>
            </div>
          </form>
        )}

        <div className="grid-4">
          {accounts.map((acc) => (
            <div key={acc.id} style={{ border: '1px solid #e2e8f0', borderTop: `4px solid ${acc.color}`, borderRadius: 12, padding: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>{acc.name}</div>
                  <span className="badge badge-slate" style={{ marginTop: 4 }}>{acc.bank_label}</span>
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button type="button" className="btn btn-outline btn-sm" style={{ padding: '4px 7px' }} onClick={() => setEditingAcc({ ...acc })}>
                    <Pencil size={13} />
                  </button>
                  {Number(acc.pocket_count || 0) === 0 && (
                    <button type="button" className="btn btn-outline btn-sm" style={{ padding: '4px 7px', color: '#be123c' }} onClick={() => handleDeleteAccount(acc.id)}>
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
              <div className="mono" style={{ fontSize: 13, fontWeight: 700, marginTop: 8, color: '#0f766e' }}>
                Alokasi: {formatRupiah(acc.total_monthly_allocation)}/bln
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Daftar & Edit Massal Sub-Kantong (1A, 1B, ...) */}
      <div className="card" style={{ marginBottom: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Layers size={18} /> Daftar Sub-Kantong (1A, 1B, ...) & Edit Massal Anggaran
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
              Total alokasi aktif: <strong className="mono">{formatRupiah(bulkMode ? bulkTotal : totalConfigured)}</strong> / bulan
              {bulkMode && bulkTotal !== totalConfigured && (
                <span style={{ marginLeft: 8, fontWeight: 700, color: bulkTotal > totalConfigured ? '#0f766e' : '#b45309' }}>
                  ({bulkTotal > totalConfigured ? '+' : ''}
                  {formatRupiah(bulkTotal - totalConfigured)} dari sebelumnya)
                </span>
              )}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {bulkMode ? (
              <>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveBulk}>
                  <Save size={15} /> Simpan Semua Perubahan
                </button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setBulkMode(false)}>
                  Batal Edit Massal
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setBulkMode(true)}>
                <Pencil size={15} /> Edit Massal Beberapa Kantong
              </button>
            )}
          </div>
        </div>

        {editingPocket && (
          <form
            onSubmit={handleUpdatePocket}
            style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 12, padding: 16, marginBottom: 16 }}
          >
            <h4 style={{ margin: '0 0 12px' }}>
              Edit {editingPocket.parent_pocket_id ? 'Sub-Kantong' : 'Kantong'}: {editingPocket.code} — {editingPocket.name}
            </h4>
            <div className="grid-3">
              <div className="field">
                <label>Nama Kantong</label>
                <input className="input" value={editingPocket.name} onChange={(e) => setEditingPocket({ ...editingPocket, name: e.target.value })} required />
              </div>
              <div className="field">
                <label>Rekening Penyimpanan</label>
                <select className="select" value={editingPocket.account_id} onChange={(e) => setEditingPocket({ ...editingPocket, account_id: Number(e.target.value) })}>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Kelompok</label>
                <input list="group-suggestions" className="input" value={editingPocket.category_group} onChange={(e) => setEditingPocket({ ...editingPocket, category_group: e.target.value })} required />
              </div>
              <div className="field">
                <label>Alokasi Bulanan (Rp)</label>
                <input
                  type="number"
                  className="input mono"
                  disabled={Boolean(editingPocket.has_children)}
                  value={editingPocket.monthly_allocation}
                  onChange={(e) => setEditingPocket({ ...editingPocket, monthly_allocation: Number(e.target.value) })}
                  required
                />
                {editingPocket.has_children && (
                  <small style={{ color: '#64748b' }}>Otomatis dihitung dari jumlah sub-kantong aktif</small>
                )}
              </div>
              <div className="field">
                <label>Target Akumulasi (Opsional)</label>
                <input type="number" className="input mono" value={editingPocket.target_amount ?? ''} onChange={(e) => setEditingPocket({ ...editingPocket, target_amount: e.target.value })} />
              </div>
              <div className="field">
                <label>Prioritas (1 = Utama)</label>
                <input type="number" className="input mono" value={editingPocket.priority} onChange={(e) => setEditingPocket({ ...editingPocket, priority: Number(e.target.value) })} />
              </div>
            </div>
            <div className="grid-2">
              <div className="field">
                <label>Keterangan</label>
                <input className="input" value={editingPocket.description || ''} onChange={(e) => setEditingPocket({ ...editingPocket, description: e.target.value })} />
              </div>
              <div className="field">
                <label>Status</label>
                <select className="select" value={editingPocket.is_active} onChange={(e) => setEditingPocket({ ...editingPocket, is_active: Number(e.target.value) })}>
                  <option value={1}>Aktif</option>
                  <option value={0}>Nonaktif</option>
                </select>
              </div>
            </div>
            {!editingPocket.has_children && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 12 }}>
                <input
                  type="checkbox"
                  checked={Number(editingPocket.is_surplus_target) === 1}
                  onChange={(e) => setEditingPocket({ ...editingPocket, is_surplus_target: e.target.checked ? 1 : 0 })}
                />
                Jadikan kantong penerima sisa otomatis jika pemasukan melebihi anggaran standar
              </label>
            )}
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="submit" className="btn btn-primary btn-sm">Simpan Perubahan</button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditingPocket(null)}>Batal</button>
            </div>
          </form>
        )}

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Kode</th>
                <th>Nama Kantong / Sub-Kantong</th>
                <th>Rekening</th>
                <th>Prioritas</th>
                <th style={{ textAlign: 'right' }}>Alokasi / Bulan</th>
                <th>Status</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {hierarchicalRows.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: '#64748b', padding: 24 }}>
                    Belum ada kantong. Gunakan form di bawah untuk membuat kantong pertama Anda.
                  </td>
                </tr>
              ) : (
                hierarchicalRows.map((p) => {
                  const isContainer = Boolean(p.has_children);
                  return (
                    <tr key={p.id} style={{ background: p.is_child ? '#f8fafc' : '#fff' }}>
                      <td>
                        <strong style={{ marginLeft: p.is_child ? 14 : 0 }}>
                          {p.is_child ? '↳ ' : ''}
                          {p.code}
                        </strong>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700, paddingLeft: p.is_child ? 10 : 0 }}>
                          {p.name}
                          {p.is_child && <span className="badge badge-blue" style={{ marginLeft: 6 }}>Sub-Kantong</span>}
                          {isContainer && <span className="badge badge-slate" style={{ marginLeft: 6 }}>Induk</span>}
                        </div>
                        <div style={{ fontSize: 11.5, color: '#64748b', paddingLeft: p.is_child ? 10 : 0 }}>{p.description}</div>
                      </td>
                      <td><span className="badge badge-slate">{p.bank_label}</span></td>
                      <td className="mono">
                        {bulkMode && !isContainer ? (
                          <input
                            type="number"
                            className="input mono"
                            style={{ width: 68, padding: '4px 7px' }}
                            value={bulkValues[p.id]?.priority ?? p.priority}
                            onChange={(e) =>
                              setBulkValues((prev) => ({
                                ...prev,
                                [p.id]: { ...prev[p.id], priority: Number(e.target.value || 1) },
                              }))
                            }
                          />
                        ) : (
                          p.priority
                        )}
                      </td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                        {isContainer ? (
                          <span style={{ color: '#64748b' }} title="Otomatis dari jumlah sub-kantong">
                            {formatRupiah(p.children_sum)}
                          </span>
                        ) : bulkMode ? (
                          <input
                            type="number"
                            className="input mono"
                            style={{ width: 135, textAlign: 'right', padding: '5px 8px' }}
                            min={0}
                            step={5000}
                            value={bulkValues[p.id]?.monthly_allocation ?? p.monthly_allocation}
                            onChange={(e) =>
                              setBulkValues((prev) => ({
                                ...prev,
                                [p.id]: { ...prev[p.id], monthly_allocation: Number(e.target.value || 0) },
                              }))
                            }
                          />
                        ) : (
                          formatRupiah(p.monthly_allocation)
                        )}
                      </td>
                      <td>
                        {bulkMode && !isContainer ? (
                          <select
                            className="select"
                            style={{ width: 105, padding: '4px 6px' }}
                            value={bulkValues[p.id]?.is_active ?? p.is_active}
                            onChange={(e) =>
                              setBulkValues((prev) => ({
                                ...prev,
                                [p.id]: { ...prev[p.id], is_active: Number(e.target.value) },
                              }))
                            }
                          >
                            <option value={1}>Aktif</option>
                            <option value={0}>Nonaktif</option>
                          </select>
                        ) : (
                          <>
                            <span className={`badge ${Number(p.is_active) === 1 ? 'badge-green' : 'badge-red'}`}>
                              {Number(p.is_active) === 1 ? 'Aktif' : 'Nonaktif'}
                            </span>
                            {Number(p.is_surplus_target) === 1 && !isContainer && (
                              <span className="badge badge-blue" style={{ marginLeft: 4 }}>Target Sisa</span>
                            )}
                          </>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 5 }}>
                          {!p.is_child && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              title="Tambah sub-kantong di dalam kantong ini"
                              onClick={() => startCreateSubPocket(p)}
                            >
                              + Sub
                            </button>
                          )}
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditingPocket({ ...p })}>
                            Ubah
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            style={{ color: '#be123c' }}
                            onClick={() => handleDeletePocket(p)}
                          >
                            <Trash2 size={13} />
                          </button>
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

      {/* Tambah Kantong atau Sub-Kantong Baru */}
      <form id="form-create-pocket" className="card" onSubmit={handleCreatePocket} style={{ marginBottom: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Plus size={17} /> {createType === 'sub' ? 'Tambah Rincian Sub-Kantong (misal 1A.1)' : 'Tambah Sub-Kantong Baru (misal 1G, 4C)'}
          </h3>
          <div className="tabs" style={{ marginBottom: 0 }}>
            <button type="button" className={`tab-btn${createType === 'pocket' ? ' active' : ''}`} onClick={() => setCreateType('pocket')}>
              Sub-Kantong di Kantong Utama (1–4)
            </button>
            <button
              type="button"
              className={`tab-btn${createType === 'sub' ? ' active' : ''}`}
              onClick={() => {
                setCreateType('sub');
                if (!newPocket.parent_pocket_id && topLevelPockets.length > 0) {
                  startCreateSubPocket(topLevelPockets[0]);
                }
              }}
              disabled={topLevelPockets.length === 0}
            >
              Pecah Sub-Kantong (misal 1A → 1A.1)
            </button>
          </div>
        </div>

        {createType === 'sub' && (
          <div className="alert alert-info">
            Jika kantong induk memiliki sub-kantong aktif, pembagian uang bulanan otomatis masuk langsung ke masing-masing sub-kantong agar tidak terhitung ganda.
          </div>
        )}

        <datalist id="group-suggestions">
          {groupSuggestions.map((g) => (
            <option key={g} value={g} />
          ))}
        </datalist>

        <div className="grid-3">
          {createType === 'sub' && (
            <div className="field">
              <label>Kantong Induk</label>
              <select
                className="select"
                value={newPocket.parent_pocket_id}
                onChange={(e) => {
                  const p = topLevelPockets.find((x) => String(x.id) === e.target.value);
                  if (p) startCreateSubPocket(p);
                }}
                required
              >
                <option value="">-- Pilih Kantong Induk --</option>
                {topLevelPockets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name} ({p.bank_label})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="field">
            <label>Kode Unik (Contoh: {createType === 'sub' ? '1A.1' : '5A'})</label>
            <input className="input" value={newPocket.code} onChange={(e) => setNewPocket({ ...newPocket, code: e.target.value })} required />
          </div>

          <div className="field">
            <label>Nama {createType === 'sub' ? 'Sub-Kantong' : 'Kantong'}</label>
            <input className="input" placeholder="Misal: Listrik PLN / Cicilan" value={newPocket.name} onChange={(e) => setNewPocket({ ...newPocket, name: e.target.value })} required />
          </div>

          {createType === 'pocket' && (
            <>
              <div className="field">
                <label>Kantong Utama (1, 2, 3, 4 ...)</label>
                <select className="select" value={newPocket.account_id} onChange={(e) => setNewPocket({ ...newPocket, account_id: e.target.value })} required>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name} ({a.bank_label})</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Kelompok / Kategori (bisa ketik baru)</label>
                <input
                  list="group-suggestions"
                  className="input"
                  placeholder="Misal: Operasional / Investasi / Hobi"
                  value={newPocket.category_group}
                  onChange={(e) => setNewPocket({ ...newPocket, category_group: e.target.value })}
                  required
                />
              </div>
            </>
          )}

          <div className="field">
            <label>Alokasi Bulanan (Rp)</label>
            <input type="number" className="input mono" min={0} value={newPocket.monthly_allocation} onChange={(e) => setNewPocket({ ...newPocket, monthly_allocation: e.target.value })} required />
          </div>

          <div className="field">
            <label>Target Dana (Opsional)</label>
            <input type="number" className="input mono" min={0} value={newPocket.target_amount} onChange={(e) => setNewPocket({ ...newPocket, target_amount: e.target.value })} />
          </div>

          <div className="field">
            <label>Prioritas (1 = Utama)</label>
            <input type="number" className="input mono" min={1} value={newPocket.priority} onChange={(e) => setNewPocket({ ...newPocket, priority: e.target.value })} />
          </div>
        </div>

        <div className="field">
          <label>Keterangan</label>
          <input className="input" value={newPocket.description} onChange={(e) => setNewPocket({ ...newPocket, description: e.target.value })} />
        </div>

        <button type="submit" className="btn btn-primary">
          <Plus size={16} /> {createType === 'sub' ? 'Tambahkan Sub-Kantong' : 'Tambahkan Kantong'}
        </button>
      </form>

      {/* Daftar Tagihan Wajib / Rutin */}
      <div className="card">
        <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 800 }}>Checklist Tagihan Rutin Anda</h3>
        <form onSubmit={handleCreateBill} className="grid-4" style={{ alignItems: 'end', marginBottom: 14 }}>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>Ambil Dari Kantong</label>
            <select className="select" value={newBill.pocket_id} onChange={(e) => setNewBill({ ...newBill, pocket_id: e.target.value })}>
              {pockets.map((p) => (
                <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
              ))}
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>Nama Tagihan / Pajak</label>
            <input className="input" placeholder="Misal: Listrik / BPJS" value={newBill.name} onChange={(e) => setNewBill({ ...newBill, name: e.target.value })} required />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>Estimasi Nominal (Rp)</label>
            <input type="number" className="input mono" value={newBill.estimated_amount} onChange={(e) => setNewBill({ ...newBill, estimated_amount: e.target.value })} required />
          </div>
          <button type="submit" className="btn btn-primary">
            <Plus size={15} /> Tambah Checklist
          </button>
        </form>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Nama Tagihan</th>
                <th>Kantong</th>
                <th style={{ textAlign: 'right' }}>Estimasi</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {bills.length === 0 ? (
                <tr><td colSpan={4} style={{ textAlign: 'center', color: '#64748b' }}>Belum ada checklist tagihan</td></tr>
              ) : (
                bills.map((b) => (
                  <tr key={b.id}>
                    <td><strong>{b.name}</strong></td>
                    <td>{b.pocket_code} — {b.pocket_name}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{formatRupiah(b.estimated_amount)}</td>
                    <td>
                      <button type="button" className="btn btn-outline btn-sm" style={{ color: '#be123c' }} onClick={() => handleDeleteBill(b.id)}>
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Jadwal Pengingat Otomatis WhatsApp milik User */}
      <div style={{ marginTop: 22 }}>
        <WaScheduleManager />
      </div>
    </div>
  );
}
