import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  PlusCircle,
  ArrowRightLeft,
  CheckCircle2,
  Circle,
  Landmark,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatRupiah, getCurrentMonth } from '../lib/format';

export default function DashboardPage() {
  const [month, setMonth] = useState(getCurrentMonth());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadDashboard(targetMonth) {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest(`/dashboard?month=${targetMonth}`);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard(month);
  }, [month]);

  async function handleToggleBill(billId) {
    try {
      await apiRequest(`/pockets/bills/${billId}/toggle`, {
        method: 'POST',
        body: JSON.stringify({ month }),
      });
      await loadDashboard(month);
    } catch (err) {
      setError(err.message);
    }
  }

  if (loading && !data) {
    return <div className="card">Memuat ringkasan kantong keuangan...</div>;
  }

  const summary = data?.summary || {};
  const accounts = data?.accounts || [];
  const kitchenWeeks = data?.kitchen_weeks || [];
  const bills = data?.bills || [];
  const recentTx = data?.recent_transactions || [];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{data?.workspace_name || 'Dashboard Multi-Kantong'}</h1>
          <p className="page-subtitle">
            Pantau saldo per rekening penyimpanan, sub-kantong, & progres tabungan target Anda.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <input
            type="month"
            className="input"
            style={{ width: 165 }}
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
          <Link to="/input-bulanan" className="btn btn-primary">
            <PlusCircle size={16} /> Input Uang Bulanan
          </Link>
          <Link to="/transaksi" className="btn btn-outline">
            <ArrowRightLeft size={16} /> Catat Pengeluaran
          </Link>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {!summary.has_allocated_this_month && (
        <div className="alert alert-info" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <span>
            Periode <strong>{month}</strong> belum memiliki alokasi gaji bulanan. Klik <strong>Input Uang Bulanan</strong> untuk membagi otomatis ke 13 kantong.
          </span>
          <Link to="/input-bulanan" className="btn btn-primary btn-sm">
            Proses Alokasi {month}
          </Link>
        </div>
      )}

      {/* 4 Summary KPI Cards */}
      <div className="grid-4" style={{ marginBottom: 22 }}>
        <div className="card">
          <div className="stat-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Total Saldo Semua Kantong</span>
            <Wallet size={16} color="#0f766e" />
          </div>
          <div className="stat-value mono">{formatRupiah(summary.total_balance)}</div>
          <div className="stat-sub">Akumulasi di 4 rekening penyimpanan</div>
        </div>

        <div className="card">
          <div className="stat-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Standar Anggaran / Bulan</span>
            <Landmark size={16} color="#1d4ed8" />
          </div>
          <div className="stat-value mono">{formatRupiah(summary.total_monthly_allocation)}</div>
          <div className="stat-sub">Total target pembagian 13 kantong aktif</div>
        </div>

        <div className="card">
          <div className="stat-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Masuk Bulan {month}</span>
            <TrendingUp size={16} color="#16a34a" />
          </div>
          <div className="stat-value mono" style={{ color: '#15803d' }}>
            {formatRupiah(summary.total_inflow_month)}
          </div>
          <div className="stat-sub">Alokasi gaji & top-up kantong</div>
        </div>

        <div className="card">
          <div className="stat-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Keluar Bulan {month}</span>
            <TrendingDown size={16} color="#be123c" />
          </div>
          <div className="stat-value mono" style={{ color: '#be123c' }}>
            {formatRupiah(summary.total_outflow_month)}
          </div>
          <div className="stat-sub">
            {summary.low_balance_count > 0 ? (
              <span style={{ color: '#b45309', fontWeight: 600 }}>
                <AlertTriangle size={12} style={{ verticalAlign: 'middle' }} /> {summary.low_balance_count} kantong saldo menipis
              </span>
            ) : (
              'Semua kantong dalam kondisi aman'
            )}
          </div>
        </div>
      </div>

      {/* 4 Rekening Bank & Kantong di Dalamnya */}
      <div style={{ display: 'grid', gap: 18, marginBottom: 22 }}>
        {accounts.map((acc) => (
          <div className="card" key={acc.id} style={{ borderTop: `4px solid ${acc.color || '#0f766e'}` }}>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                paddingBottom: 14,
                marginBottom: 14,
                borderBottom: '1px solid #e2e8f0',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: '50%',
                      background: acc.color || '#0f766e',
                    }}
                  />
                  <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>{acc.name}</h2>
                  <span className="badge badge-slate">{acc.bank_label}</span>
                </div>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>{acc.description}</p>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>
                  Alokasi Standar: <span className="mono">{formatRupiah(acc.total_monthly_allocation)}/bln</span>
                </div>
                <div className="mono" style={{ fontSize: 20, fontWeight: 800, color: acc.color || '#0f766e' }}>
                  {formatRupiah(acc.total_balance)}
                </div>
              </div>
            </div>

            <div className="grid-3">
              {acc.pockets.map((p) => {
                const targetPct = p.target_progress_pct;
                const displayAlloc = p.effective_allocation ?? p.monthly_allocation;
                const displayBalance = p.effective_balance ?? p.current_balance;
                const monthlyRemainPct =
                  displayAlloc > 0
                    ? Math.min(100, Math.round((Number(displayBalance) / Number(displayAlloc)) * 100))
                    : 0;
                const barPct = targetPct !== null && p.category_group !== 'Dana Operasional Bulanan' ? targetPct : monthlyRemainPct;

                return (
                  <div
                    key={p.id}
                    style={{
                      border: p.parent_pocket_id ? '1px dashed #94a3b8' : '1px solid #e2e8f0',
                      borderRadius: 12,
                      padding: '14px 15px',
                      background: p.is_low_balance ? '#fffbeb' : p.parent_pocket_id ? '#f8fafc' : '#fcfdfd',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <div>
                        <span className="badge badge-slate" style={{ marginBottom: 6 }}>
                          {p.parent_pocket_id ? `↳ ${p.code}` : p.code}
                        </span>
                        {p.parent_pocket_id && <span className="badge badge-blue" style={{ marginLeft: 4 }}>Sub-Kantong</span>}
                        {p.has_children && <span className="badge badge-slate" style={{ marginLeft: 4 }}>{p.children_count} Sub</span>}
                        <div style={{ fontWeight: 700, fontSize: 14.5, lineHeight: 1.3 }}>{p.name}</div>
                      </div>
                      {p.is_low_balance && <span className="badge badge-amber">Menipis</span>}
                      {p.is_surplus_target === 1 && !p.has_children && <span className="badge badge-blue">Target Sisa</span>}
                    </div>

                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 6, minHeight: 32 }}>{p.description}</div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 10 }}>
                      <div>
                        <div style={{ fontSize: 11, color: '#64748b' }}>
                          {p.has_children ? 'Total Saldo (termasuk Sub)' : 'Saldo Saat Ini'}
                        </div>
                        <div className="mono" style={{ fontSize: 18, fontWeight: 800 }}>
                          {formatRupiah(displayBalance)}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: 11, color: '#64748b' }}>Jatah / Bln</div>
                        <div className="mono" style={{ fontSize: 13, fontWeight: 700, color: '#334155' }}>
                          {formatRupiah(displayAlloc)}
                        </div>
                      </div>
                    </div>

                    <div className="progress-track" style={{ marginTop: 10 }}>
                      <div
                        className="progress-fill"
                        style={{
                          width: `${Math.max(4, barPct)}%`,
                          background: p.is_low_balance ? '#d97706' : acc.color || '#0f766e',
                        }}
                      />
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: '#64748b', marginTop: 6 }}>
                      <span>Keluar bln ini: {formatRupiah(p.outflow_month)}</span>
                      {p.target_amount && p.category_group !== 'Dana Operasional Bulanan' ? (
                        <span>
                          Target: {formatRupiah(p.target_amount)} ({p.target_progress_pct}%)
                        </span>
                      ) : (
                        <span>{p.target_period_label || 'Bulanan'}</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Dapur Mingguan + Checklist Tagihan + Riwayat Terbaru */}
      <div className="grid-2" style={{ marginBottom: 22 }}>
        <div className="card">
          <h3 style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 800 }}>
            Pelacak Belanja Dapur Mingguan ({month})
          </h3>
          <p style={{ margin: '0 0 14px', fontSize: 12.5, color: '#64748b' }}>
            Target ±Rp350.000/minggu (Total Rp1.400.000/bulan untuk 4 anggota keluarga)
          </p>
          <div style={{ display: 'grid', gap: 10 }}>
            {kitchenWeeks.map((w) => {
              const pct = Math.min(100, Math.round((w.spent / w.budget) * 100));
              const over = w.spent > w.budget;
              return (
                <div key={w.week_number}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                    <span style={{ fontWeight: 600 }}>Minggu ke-{w.week_number}</span>
                    <span className="mono" style={{ fontWeight: 700, color: over ? '#be123c' : '#0f172a' }}>
                      {formatRupiah(w.spent)} / {formatRupiah(w.budget)}
                    </span>
                  </div>
                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{ width: `${pct}%`, background: over ? '#be123c' : '#0f766e' }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card">
          <h3 style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 800 }}>
            Checklist Tagihan Wajib & Pajak ({month})
          </h3>
          <p style={{ margin: '0 0 14px', fontSize: 12.5, color: '#64748b' }}>
            Klik untuk menandai tagihan Listrik, Air, Internet (Rp433.000 + penyangga Rp17.000) & pajak motor
          </p>
          <div style={{ display: 'grid', gap: 8 }}>
            {bills.map((b) => (
              <div
                key={b.id}
                onClick={() => handleToggleBill(b.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '9px 12px',
                  borderRadius: 10,
                  border: '1px solid #e2e8f0',
                  cursor: 'pointer',
                  background: b.is_paid_this_month ? '#f0fdf4' : '#fff',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {b.is_paid_this_month ? (
                    <CheckCircle2 size={18} color="#16a34a" />
                  ) : (
                    <Circle size={18} color="#94a3b8" />
                  )}
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 600, textDecoration: b.is_paid_this_month ? 'line-through' : 'none' }}>
                      {b.name}
                    </div>
                    <div style={{ fontSize: 11.5, color: '#64748b' }}>
                      Jatuh tempo tgl {b.due_day || '-'} · {b.pocket_code} {b.pocket_name}
                    </div>
                  </div>
                </div>
                <span className="mono" style={{ fontWeight: 700, fontSize: 13 }}>
                  {formatRupiah(b.estimated_amount)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Transaksi Terbaru */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Mutasi Transaksi Terbaru</h3>
          <Link to="/transaksi" className="btn btn-outline btn-sm">
            Lihat Semua
          </Link>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Kantong</th>
                <th>Rekening</th>
                <th>Jenis</th>
                <th>Keterangan</th>
                <th style={{ textAlign: 'right' }}>Nominal</th>
                <th style={{ textAlign: 'right' }}>Saldo Akhir</th>
              </tr>
            </thead>
            <tbody>
              {recentTx.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: '#64748b', padding: 24 }}>
                    Belum ada mutasi transaksi
                  </td>
                </tr>
              ) : (
                recentTx.map((tx) => {
                  const isIn = ['allocation', 'income', 'transfer_in'].includes(tx.tx_type);
                  return (
                    <tr key={tx.id}>
                      <td className="mono" style={{ fontSize: 12.5 }}>{tx.tx_date}</td>
                      <td>
                        <strong>{tx.pocket_code}</strong> {tx.pocket_name}
                      </td>
                      <td>
                        <span className="badge badge-slate">{tx.bank_label}</span>
                      </td>
                      <td>
                        <span className={`badge ${isIn ? 'badge-green' : 'badge-red'}`}>
                          {tx.tx_type}
                        </span>
                      </td>
                      <td>
                        {tx.description}
                        {tx.category_tag && tx.category_tag.startsWith('Di Luar Pos:') && (
                          <span className="badge badge-amber" style={{ marginLeft: 6 }}>
                            {tx.category_tag}
                          </span>
                        )}
                      </td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: isIn ? '#15803d' : '#be123c' }}>
                        {isIn ? '+' : '-'}
                        {formatRupiah(tx.amount)}
                      </td>
                      <td className="mono" style={{ textAlign: 'right' }}>
                        {formatRupiah(tx.balance_after)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
