import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  ReferenceLine,
} from 'recharts';
import { apiRequest } from '../lib/api';
import { formatRupiah, formatShortRupiah, getCurrentMonth } from '../lib/format';

export default function AnalyticsPage() {
  const [month, setMonth] = useState(getCurrentMonth());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    apiRequest(`/analytics?month=${month}&months=12`)
      .then((res) => setData(res))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [month]);

  if (loading && !data) {
    return <div className="card">Memuat grafik & analitik keuangan...</div>;
  }

  const trend = data?.monthly_trend || [];
  const accounts = data?.account_summary || [];
  const pockets = data?.pocket_comparison || [];
  const kitchenWeekly = (data?.kitchen_weekly || []).filter((w) => w.period === month);
  const goals = data?.goal_trackers || [];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Menu Grafik & Progres Target</h1>
          <p className="page-subtitle">
            Visualisasi arus kas bulanan, realisasi anggaran per kantong, sebaran rekening, dan proyeksi tabungan target.
          </p>
        </div>
        <div className="page-actions">
          <input type="month" className="input filter-control" style={{ width: 170 }} value={month} onChange={(e) => setMonth(e.target.value)} />
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="grid-2" style={{ marginBottom: 20 }}>
        {/* 1. Tren Pemasukan vs Pengeluaran */}
        <div className="card">
          <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 800 }}>
            Tren Pemasukan vs Pengeluaran Bulanan
          </h3>
          <div style={{ width: '100%', height: 290 }}>
            <ResponsiveContainer>
              <AreaChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="period" fontSize={12} />
                <YAxis tickFormatter={(v) => formatShortRupiah(v)} fontSize={11} width={72} />
                <Tooltip formatter={(value) => formatRupiah(value)} />
                <Legend />
                <Area type="monotone" dataKey="total_inflow" name="Pemasukan" stroke="#0f766e" fill="#99f6e4" strokeWidth={2} />
                <Area type="monotone" dataKey="total_outflow" name="Pengeluaran" stroke="#be123c" fill="#fecdd3" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2. Proporsi Saldo per Rekening */}
        <div className="card">
          <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 800 }}>
            Sebaran Saldo per Rekening Penyimpanan
          </h3>
          <div style={{ width: '100%', height: 290 }}>
            <ResponsiveContainer>
              <PieChart>
                <Pie
                  data={accounts}
                  dataKey="total_balance"
                  nameKey="bank_label"
                  cx="50%"
                  cy="48%"
                  innerRadius={54}
                  outerRadius={88}
                  paddingAngle={3}
                  labelLine={false}
                  label={({ percent }) => (percent > 0.04 ? `${Math.round(percent * 100)}%` : '')}
                >
                  {accounts.map((acc) => (
                    <Cell key={acc.id} fill={acc.color || '#0f766e'} />
                  ))}
                </Pie>
                <Tooltip formatter={(value) => formatRupiah(value)} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 3. Anggaran Bulanan vs Realisasi Keluar per Kantong */}
      <div className="card" style={{ marginBottom: 20 }}>
        <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 800 }}>
          Perbandingan Jatah Bulanan vs Pemakaian ({month}) per Kantong
        </h3>
        <div style={{ width: '100%', height: 340 }}>
          <ResponsiveContainer>
            <BarChart data={pockets}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="code" fontSize={12} />
              <YAxis tickFormatter={(v) => formatShortRupiah(v)} fontSize={11} width={72} />
              <Tooltip
                formatter={(value) => formatRupiah(value)}
                labelFormatter={(code) => {
                  const found = pockets.find((p) => p.code === code);
                  return found ? `${found.code} — ${found.name}` : code;
                }}
              />
              <Legend />
              <Bar dataKey="monthly_allocation" name="Anggaran/Bulan" fill="#94a3b8" radius={[6, 6, 0, 0]} />
              <Bar dataKey="month_outflow" name="Keluar Bulan Ini" fill="#be123c" radius={[6, 6, 0, 0]} />
              <Bar dataKey="current_balance" name="Saldo Saat Ini" fill="#0f766e" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid-2">
        {/* 4. Grafik Dapur Mingguan */}
        <div className="card">
          <h3 style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 800 }}>
            Pengeluaran Dapur Mingguan ({month})
          </h3>
          <p style={{ margin: '0 0 12px', fontSize: 12.5, color: '#64748b' }}>
            Garis batas putus-putus = Rp350.000/minggu (untuk 4 anggota keluarga)
          </p>
          <div style={{ width: '100%', height: 250 }}>
            <ResponsiveContainer>
              <BarChart data={kitchenWeekly}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="week_number" tickFormatter={(w) => `Minggu ${w}`} fontSize={12} />
                <YAxis tickFormatter={(v) => formatShortRupiah(v)} fontSize={11} width={68} />
                <Tooltip formatter={(value) => formatRupiah(value)} />
                <ReferenceLine y={350000} stroke="#b45309" strokeDasharray="4 4" />
                <Bar dataKey="spent" name="Belanja Dapur" fill="#0f766e" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 5. Progres & Proyeksi Target Tabungan */}
        <div className="card">
          <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 800 }}>
            Progres & Estimasi Target Dana Jangka Menengah/Tahunan
          </h3>
          <div style={{ display: 'grid', gap: 12 }}>
            {goals.map((g) => (
              <div key={g.id} style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: '10px 12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div>
                    <span className="badge badge-slate" style={{ marginRight: 6 }}>{g.code}</span>
                    <strong style={{ fontSize: 13.5 }}>{g.name}</strong>
                    <span className="badge badge-blue" style={{ marginLeft: 6 }}>{g.bank_label}</span>
                  </div>
                  <span className="mono" style={{ fontSize: 12.5, fontWeight: 700 }}>{g.progress_pct}%</span>
                </div>
                <div className="progress-track" style={{ margin: '8px 0' }}>
                  <div className="progress-fill" style={{ width: `${Math.max(3, g.progress_pct)}%`, background: '#1d4ed8' }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#64748b' }}>
                  <span className="mono">
                    {formatRupiah(g.current_balance)} / {formatRupiah(g.target_amount)}
                  </span>
                  <span>
                    {g.remaining_amount > 0
                      ? `±${g.estimated_months_left} bln lagi (@${formatRupiah(g.monthly_allocation)}/bln)`
                      : 'Target tercapai!'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
