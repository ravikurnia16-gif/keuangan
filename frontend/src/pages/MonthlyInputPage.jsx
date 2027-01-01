import React, { useEffect, useState } from 'react';
import { Sparkles, CheckCircle2, AlertCircle, Calendar, Send } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatRupiah, getCurrentMonth, getTodayDate } from '../lib/format';

export default function MonthlyInputPage() {
  const [periodMonth, setPeriodMonth] = useState(getCurrentMonth());
  const [incomeDate, setIncomeDate] = useState(getTodayDate());
  const [sourceName, setSourceName] = useState('Gaji Bulanan');
  const [totalAmount, setTotalAmount] = useState(4500000);
  const [mode, setMode] = useState('fixed_surplus');
  const [surplusPocketId, setSurplusPocketId] = useState('');
  const [notes, setNotes] = useState('');
  const [sendWa, setSendWa] = useState(true);

  const [pockets, setPockets] = useState([]);
  const [preview, setPreview] = useState(null);
  const [customMap, setCustomMap] = useState({});
  const [batches, setBatches] = useState([]);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function loadInitial() {
    try {
      const [pRes, bRes, sRes] = await Promise.all([
        apiRequest('/pockets'),
        apiRequest('/transactions/monthly-batches'),
        apiRequest('/settings'),
      ]);
      setPockets(pRes.pockets || []);
      setBatches(bRes.batches || []);
      const defaultSurplus = pRes.pockets?.find((p) => Number(p.is_surplus_target) === 1);
      if (defaultSurplus) setSurplusPocketId(String(defaultSurplus.id));
      if (sRes.settings?.default_monthly_income) {
        setTotalAmount(Number(sRes.settings.default_monthly_income));
      }
      if (sRes.settings?.default_split_mode) {
        setMode(sRes.settings.default_split_mode);
      }
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadInitial();
  }, []);

  async function fetchPreview(amt = totalAmount, selectedMode = mode, surplusId = surplusPocketId) {
    if (!amt || Number(amt) <= 0) return;
    setLoadingPreview(true);
    setError('');
    try {
      const effectiveMode = selectedMode === 'custom' ? 'fixed_surplus' : selectedMode;
      const res = await apiRequest('/transactions/monthly-income/preview', {
        method: 'POST',
        body: JSON.stringify({
          total_amount: Number(amt),
          mode: effectiveMode,
          surplus_pocket_id: surplusId ? Number(surplusId) : null,
        }),
      });
      setPreview(res.preview);
      const nextCustom = {};
      for (const item of res.preview.allocations) {
        nextCustom[item.pocket_id] = item.allocated_amount;
      }
      setCustomMap(nextCustom);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingPreview(false);
    }
  }

  useEffect(() => {
    if (pockets.length > 0 && Number(totalAmount) > 0) {
      const timer = setTimeout(() => {
        fetchPreview(totalAmount, mode, surplusPocketId);
      }, 220);
      return () => clearTimeout(timer);
    }
  }, [totalAmount, mode, surplusPocketId, pockets.length]);

  const customTotal = Object.values(customMap).reduce((s, v) => s + Math.round(Number(v || 0)), 0);
  const customDiff = Math.round(Number(totalAmount || 0)) - customTotal;

  async function handleSubmit(e) {
    e.preventDefault();
    setMessage('');
    setError('');
    setSubmitting(true);
    try {
      const payload = {
        period_month: periodMonth,
        income_date: incomeDate,
        source_name: sourceName,
        total_amount: Number(totalAmount),
        mode,
        surplus_pocket_id: surplusPocketId ? Number(surplusPocketId) : null,
        notes,
        send_wa: sendWa,
      };
      if (mode === 'custom') {
        payload.custom_allocations = Object.entries(customMap).map(([pocket_id, allocated_amount]) => ({
          pocket_id: Number(pocket_id),
          allocated_amount: Math.round(Number(allocated_amount || 0)),
        }));
      }

      const res = await apiRequest('/transactions/monthly-income', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      let fullMsg = res.message;
      if (res.wa_notification?.ok) {
        fullMsg += res.wa_notification.connected
          ? ' • Slip WA masuk ke Kantong Pengiriman (jeda mengetik otomatis).'
          : ' • WA belum terhubung: slip WA disimpan di Kantong & akan terkirim otomatis saat terkoneksi ulang.';
      }
      setMessage(fullMsg);
      await loadInitial();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Input Uang Bulanan (Pembagian Otomatis)</h1>
          <p className="page-subtitle">
            Masukkan total pemasukan bulanan — sistem otomatis mendistribusikan ke 13 kantong pada 4 rekening bank.
          </p>
        </div>
      </div>

      {message && (
        <div className="alert alert-success">
          <CheckCircle2 size={18} />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="alert alert-error">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      <div className="grid-2" style={{ alignItems: 'start', marginBottom: 22 }}>
        {/* Form Input */}
        <form className="card" onSubmit={handleSubmit}>
          <h3 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 800 }}>Detail Pemasukan Bulanan</h3>

          <div className="grid-2">
            <div className="field">
              <label>Periode Bulan</label>
              <input
                type="month"
                className="input"
                value={periodMonth}
                onChange={(e) => setPeriodMonth(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>Tanggal Masuk</label>
              <input
                type="date"
                className="input"
                value={incomeDate}
                onChange={(e) => setIncomeDate(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="field">
            <label>Sumber Dana</label>
            <input
              className="input"
              value={sourceName}
              onChange={(e) => setSourceName(e.target.value)}
              placeholder="Contoh: Gaji Bulanan / Gaji + Tunjangan"
              required
            />
          </div>

          <div className="field">
            <label>Total Uang Bulanan Diterima (Rp)</label>
            <input
              type="number"
              className="input mono"
              style={{ fontSize: 18, fontWeight: 800 }}
              min={1000}
              step={1000}
              value={totalAmount}
              onChange={(e) => setTotalAmount(e.target.value)}
              required
            />
            <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              {[4500000, 5000000, 4000000, 6000000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="btn btn-outline btn-sm mono"
                  onClick={() => setTotalAmount(preset)}
                >
                  {formatRupiah(preset)}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>Skema Pembagian Otomatis</label>
            <select className="select" value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="fixed_surplus">
                Nominal Tetap per Kantong (Sisa ke Target / Kurang ikut Prioritas)
              </option>
              <option value="proportional">
                Proporsional (%) Mengikuti Bobot Anggaran
              </option>
              <option value="custom">
                Custom / Sesuaikan Nominal Manual Sebelum Simpan
              </option>
            </select>
          </div>

          <div className="field">
            <label>Kantong Penerima Sisa / Pembulatan</label>
            <select
              className="select"
              value={surplusPocketId}
              onChange={(e) => setSurplusPocketId(e.target.value)}
            >
              {pockets.filter((p) => !p.has_children).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.parent_code ? `${p.code} — ${p.name} (Sub ${p.parent_code})` : `${p.code} — ${p.name}`} ({p.bank_label})
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>Catatan (Opsional)</label>
            <input
              className="input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan tambahan bulan ini..."
            />
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, marginBottom: 16, cursor: 'pointer' }}>
            <input type="checkbox" checked={sendWa} onChange={(e) => setSendWa(e.target.checked)} />
            <span>Kirim rincian alokasi otomatis via WhatsApp Web JS (jika terhubung & aktif)</span>
          </label>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', padding: '12px 16px', fontSize: 14.5 }}
            disabled={submitting || (mode === 'custom' && customDiff !== 0)}
          >
            <Sparkles size={17} />
            {submitting ? 'Memproses Distribusi...' : `Bagikan ${formatRupiah(totalAmount)} ke Kantong`}
          </button>
        </form>

        {/* Live Preview */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Preview Pembagian Kantong</h3>
            {loadingPreview && <span className="badge badge-slate">Menghitung...</span>}
          </div>

          {preview && (
            <>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
                <span className="badge badge-blue">Standar: {formatRupiah(preview.configured_total)}</span>
                {preview.surplus > 0 && (
                  <span className="badge badge-green">Surplus: +{formatRupiah(preview.surplus)}</span>
                )}
                {preview.shortfall > 0 && (
                  <span className="badge badge-amber">Selisih Kurang: -{formatRupiah(preview.shortfall)}</span>
                )}
                {mode === 'custom' && (
                  <span className={`badge ${customDiff === 0 ? 'badge-green' : 'badge-red'}`}>
                    Sisa Belum Teralokasi: {formatRupiah(customDiff)}
                  </span>
                )}
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Kantong</th>
                      <th>Rekening</th>
                      <th style={{ textAlign: 'right' }}>Standar</th>
                      <th style={{ textAlign: 'right' }}>Diterima</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.allocations.map((item) => (
                      <tr key={item.pocket_id}>
                        <td>
                          <strong>{item.code}</strong> {item.name}
                          {item.parent_code && (
                            <div style={{ fontSize: 11, color: '#1d4ed8', fontWeight: 600 }}>
                              ↳ Sub dari {item.parent_code} {item.parent_name}
                            </div>
                          )}
                          {item.surplus_added > 0 && (
                            <div style={{ fontSize: 11, color: '#0f766e', fontWeight: 600 }}>
                              +{formatRupiah(item.surplus_added)} sisa/pembulatan
                            </div>
                          )}
                        </td>
                        <td>
                          <span className="badge badge-slate">{item.bank_label}</span>
                        </td>
                        <td className="mono" style={{ textAlign: 'right', color: '#64748b' }}>
                          {formatRupiah(item.target_monthly)}
                        </td>
                        <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                          {mode === 'custom' ? (
                            <input
                              type="number"
                              className="input mono"
                              style={{ width: 130, textAlign: 'right', padding: '5px 8px' }}
                              min={0}
                              value={customMap[item.pocket_id] ?? 0}
                              onChange={(e) =>
                                setCustomMap((prev) => ({
                                  ...prev,
                                  [item.pocket_id]: Number(e.target.value || 0),
                                }))
                              }
                            />
                          ) : (
                            <span style={{ color: item.allocated_amount === 0 ? '#be123c' : '#0f172a' }}>
                              {formatRupiah(item.allocated_amount)}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Riwayat Batch Input Bulanan */}
      <div className="card">
        <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Calendar size={17} /> Riwayat Input Pemasukan Bulanan
        </h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Periode</th>
                <th>Tanggal</th>
                <th>Sumber Dana</th>
                <th>Skema</th>
                <th>Diinput Oleh</th>
                <th style={{ textAlign: 'right' }}>Total Dibagikan</th>
              </tr>
            </thead>
            <tbody>
              {batches.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: '#64748b', padding: 20 }}>
                    Belum ada riwayat pembagian bulanan
                  </td>
                </tr>
              ) : (
                batches.map((b) => (
                  <tr key={b.id}>
                    <td className="mono" style={{ fontWeight: 700 }}>{b.period_month}</td>
                    <td className="mono">{b.income_date}</td>
                    <td>{b.source_name}</td>
                    <td><span className="badge badge-blue">{b.split_mode}</span></td>
                    <td>{b.created_by_name || '-'}</td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 800, color: '#0f766e' }}>
                      {formatRupiah(b.total_amount)}
                    </td>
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
