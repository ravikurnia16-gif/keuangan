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

function useIsMobile(breakpoint = 720) {
  const [isMobile, setIsMobile] = useState(
    typeof window !== 'undefined' ? window.innerWidth <= breakpoint : false
  );

  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${breakpoint}px)`);
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [breakpoint]);

  return isMobile;
}

function compactAxis(value) {
  const num = Number(value || 0);
  if (Math.abs(num) >= 1000000) {
    return `${(num / 1000000).toFixed(1).replace(/\.0$/, '')}jt`;
  }
  if (Math.abs(num) >= 1000) {
    return `${Math.round(num / 1000)}rb`;
  }
  return String(num);
}

const TOOLTIP_STYLE = {
  borderRadius: 10,
  border: '1px solid #e2e8f0',
  boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
  fontSize: 12.5,
};

export default function AnalyticsPage() {
  const [month, setMonth] = useState(getCurrentMonth());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const isMobile = useIsMobile(720);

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
  const rawKitchen = (data?.kitchen_weekly || []).filter((w) => w.period === month);
  const weeklyBudget = Number(data?.weekly_budget || 350000);
  const kitchenWeekly = [1, 2, 3, 4].map((w) => {
    const found = rawKitchen.find((r) => Number(r.week_number) === w);
    return { week_number: w, label: `M${w}`, spent: Number(found?.spent || 0), budget: weeklyBudget };
  });
  const goals = data?.goal_trackers || [];

  const totalAccountBalance = accounts.reduce((s, a) => s + Number(a.total_balance || 0), 0);
  const currentMonthTrend = trend.find((t) => t.period === month) || {
    total_inflow: pockets.reduce((s, p) => s + Number(p.month_inflow || 0), 0),
    total_outflow: pockets.reduce((s, p) => s + Number(p.month_outflow || 0), 0),
  };
  const currentNet = Number(currentMonthTrend.total_inflow || 0) - Number(currentMonthTrend.total_outflow || 0);

  const pocketChartData = pockets.map((p) => ({
    ...p,
    short_label: `${p.code} ${p.name.length > 14 ? `${p.name.slice(0, 14)}…` : p.name}`,
  }));

  const mobileBarHeight = Math.max(360, pocketChartData.length * 46 + 40);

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

      {/* Ringkasan Cepat Bulan Terpilih */}
      <div className="grid-3" style={{ marginBottom: 18 }}>
        <div className="card">
          <div className="stat-label">Pemasukan ({month})</div>
          <div className="stat-value mono" style={{ color: '#0f766e' }}>
            {formatRupiah(currentMonthTrend.total_inflow)}
          </div>
        </div>
        <div className="card">
          <div className="stat-label">Pengeluaran ({month})</div>
          <div className="stat-value mono" style={{ color: '#be123c' }}>
            {formatRupiah(currentMonthTrend.total_outflow)}
          </div>
        </div>
        <div className="card">
          <div className="stat-label">Selisih Bersih ({month})</div>
          <div className="stat-value mono" style={{ color: currentNet >= 0 ? '#1d4ed8' : '#be123c' }}>
            {currentNet >= 0 ? '+' : ''}
            {formatRupiah(currentNet)}
          </div>
        </div>
      </div>

      <div className="grid-2" style={{ marginBottom: 20 }}>
        {/* 1. Tren Pemasukan vs Pengeluaran */}
        <div className="card">
          <h3 style={{ margin: '0 0 12px', fontSize: 15.5, fontWeight: 800 }}>
            Tren Pemasukan vs Pengeluaran
          </h3>
          {trend.length === 0 ? (
            <div style={{ padding: '36px 12px', textAlign: 'center', color: '#64748b', fontSize: 13.5 }}>
              Belum ada riwayat transaksi untuk menampilkan grafik tren.
            </div>
          ) : (
            <div style={{ width: '100%', height: isMobile ? 235 : 290 }}>
              <ResponsiveContainer>
                <AreaChart data={trend} margin={{ top: 8, right: 8, left: isMobile ? -14 : 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="period" fontSize={11} tickFormatter={(v) => (isMobile ? v.slice(2) : v)} />
                  <YAxis tickFormatter={compactAxis} fontSize={11} width={isMobile ? 48 : 64} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => formatRupiah(value)} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area type="monotone" dataKey="total_inflow" name="Masuk" stroke="#0f766e" fill="#99f6e4" strokeWidth={2} />
                  <Area type="monotone" dataKey="total_outflow" name="Keluar" stroke="#be123c" fill="#fecdd3" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 2. Proporsi Saldo per Rekening */}
        <div className="card">
          <h3 style={{ margin: '0 0 10px', fontSize: 15.5, fontWeight: 800 }}>
            Sebaran Saldo per Kantong Utama / Rekening
          </h3>
          {totalAccountBalance <= 0 ? (
            <div style={{ padding: '36px 12px', textAlign: 'center', color: '#64748b', fontSize: 13.5 }}>
              Total saldo masih Rp0. Catat pemasukan bulanan untuk melihat sebaran saldo.
            </div>
          ) : (
            <>
              <div style={{ width: '100%', height: isMobile ? 205 : 230 }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie
                      data={accounts}
                      dataKey="total_balance"
                      nameKey="bank_label"
                      cx="50%"
                      cy="50%"
                      innerRadius={isMobile ? 44 : 55}
                      outerRadius={isMobile ? 76 : 88}
                      paddingAngle={3}
                      labelLine={false}
                      label={({ percent }) => (percent >= 0.06 ? `${Math.round(percent * 100)}%` : '')}
                    >
                      {accounts.map((acc) => (
                        <Cell key={acc.id} fill={acc.color || '#0f766e'} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => formatRupiah(value)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div style={{ display: 'grid', gap: 7, marginTop: 6 }}>
                {accounts.map((acc) => {
                  const pct = totalAccountBalance > 0 ? Math.round((Number(acc.total_balance) / totalAccountBalance) * 100) : 0;
                  return (
                    <div
                      key={acc.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 12.5,
                        padding: '6px 9px',
                        borderRadius: 8,
                        background: '#f8fafc',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <span style={{ width: 10, height: 10, borderRadius: '50%', background: acc.color || '#0f766e', flexShrink: 0 }} />
                        <span style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {acc.bank_label}
                        </span>
                        <span className="badge badge-slate">{pct}%</span>
                      </div>
                      <span className="mono" style={{ fontWeight: 700, flexShrink: 0 }}>
                        {formatRupiah(acc.total_balance)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      {/* 3. Anggaran Bulanan vs Realisasi Keluar per Kantong */}
      <div className="card" style={{ marginBottom: 20 }}>
        <h3 style={{ margin: '0 0 4px', fontSize: 15.5, fontWeight: 800 }}>
          Perbandingan {data?.has_batch_for_month ? 'Alokasi Aktual' : 'Anggaran'} vs Pemakaian ({month})
        </h3>
        <p style={{ margin: '0 0 12px', fontSize: 12, color: '#64748b' }}>
          {data?.has_batch_for_month
            ? `Menampilkan alokasi aktual yang dibagikan pada bulan ${month} (terkunci dari perubahan anggaran bulan berikutnya).`
            : isMobile
            ? 'Tampilan horizontal agar setiap sub-kantong mudah dibaca di layar HP.'
            : 'Sentuh batang grafik untuk melihat detail nominal tiap sub-kantong.'}
        </p>

        {pocketChartData.length === 0 ? (
          <div style={{ padding: '30px 12px', textAlign: 'center', color: '#64748b', fontSize: 13.5 }}>
            Belum ada sub-kantong aktif.
          </div>
        ) : isMobile ? (
          <div style={{ width: '100%', height: mobileBarHeight }}>
            <ResponsiveContainer>
              <BarChart
                data={pocketChartData}
                layout="vertical"
                margin={{ top: 4, right: 12, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tickFormatter={compactAxis} fontSize={10.5} />
                <YAxis type="category" dataKey="short_label" width={115} fontSize={11} tick={{ fill: '#334155' }} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(value) => formatRupiah(value)}
                  labelFormatter={(_, payload) => {
                    const row = payload?.[0]?.payload;
                    return row ? `${row.code} — ${row.name}` : '';
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="budget_for_month" name={data?.has_batch_for_month ? 'Alokasi Bln Ini' : 'Anggaran'} fill="#94a3b8" radius={[0, 4, 4, 0]} barSize={9} />
                <Bar dataKey="month_outflow" name="Keluar" fill="#be123c" radius={[0, 4, 4, 0]} barSize={9} />
                <Bar dataKey="current_balance" name="Saldo" fill="#0f766e" radius={[0, 4, 4, 0]} barSize={9} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div style={{ width: '100%', height: 340 }}>
            <ResponsiveContainer>
              <BarChart data={pocketChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="code" fontSize={12} />
                <YAxis tickFormatter={compactAxis} fontSize={11} width={64} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(value) => formatRupiah(value)}
                  labelFormatter={(code) => {
                    const found = pockets.find((p) => p.code === code);
                    return found ? `${found.code} — ${found.name}` : code;
                  }}
                />
                <Legend />
                <Bar dataKey="budget_for_month" name={data?.has_batch_for_month ? 'Alokasi Bulan Ini' : 'Anggaran/Bulan'} fill="#94a3b8" radius={[6, 6, 0, 0]} />
                <Bar dataKey="month_outflow" name="Keluar Bulan Ini" fill="#be123c" radius={[6, 6, 0, 0]} />
                <Bar dataKey="current_balance" name="Saldo Saat Ini" fill="#0f766e" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="grid-2">
        {/* 4. Grafik Dapur Mingguan */}
        <div className="card">
          <h3 style={{ margin: '0 0 4px', fontSize: 15.5, fontWeight: 800 }}>
            {data?.weekly_pocket_name || 'Pengeluaran Mingguan'} ({month})
          </h3>
          <p style={{ margin: '0 0 12px', fontSize: 12, color: '#64748b' }}>
            Garis batas putus-putus = {formatRupiah(weeklyBudget)}/minggu
          </p>
          <div style={{ width: '100%', height: isMobile ? 225 : 250 }}>
            <ResponsiveContainer>
              <BarChart data={kitchenWeekly} margin={{ top: 8, right: 8, left: isMobile ? -14 : 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" fontSize={12} />
                <YAxis tickFormatter={compactAxis} fontSize={11} width={isMobile ? 48 : 60} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(value) => formatRupiah(value)}
                  labelFormatter={(l) => `Minggu ke-${String(l).replace('M', '')}`}
                />
                <ReferenceLine y={weeklyBudget} stroke="#b45309" strokeDasharray="4 4" />
                <Bar dataKey="spent" name="Belanja Mingguan" fill="#0f766e" radius={[6, 6, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 5. Progres & Proyeksi Target Tabungan */}
        <div className="card">
          <h3 style={{ margin: '0 0 12px', fontSize: 15.5, fontWeight: 800 }}>
            Progres & Estimasi Target Tabungan
          </h3>
          {goals.length === 0 ? (
            <div style={{ padding: '30px 12px', textAlign: 'center', color: '#64748b', fontSize: 13.5 }}>
              Belum ada sub-kantong dengan target akumulasi jangka menengah/tahunan.
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 12 }}>
              {goals.map((g) => (
                <div key={g.id} style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: '10px 12px' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                      <span className="badge badge-slate">{g.code}</span>
                      <strong style={{ fontSize: 13.5 }}>{g.name}</strong>
                      <span className="badge badge-blue">{g.bank_label}</span>
                    </div>
                    <span className="mono" style={{ fontSize: 12.5, fontWeight: 800, color: '#1d4ed8' }}>{g.progress_pct}%</span>
                  </div>
                  <div className="progress-track" style={{ margin: '8px 0' }}>
                    <div className="progress-fill" style={{ width: `${Math.max(3, g.progress_pct)}%`, background: '#1d4ed8' }} />
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 6, fontSize: 12, color: '#64748b' }}>
                    <span className="mono" style={{ fontWeight: 600 }}>
                      {formatRupiah(g.current_balance)} / {formatRupiah(g.target_amount)}
                    </span>
                    <span>
                      {g.remaining_amount > 0
                        ? `±${g.estimated_months_left} bln lagi (@${formatShortRupiah(g.monthly_allocation)}/bln)`
                        : 'Target tercapai!'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
