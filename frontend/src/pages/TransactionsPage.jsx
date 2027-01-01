import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle, ArrowLeftRight, Search, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatRupiah, getTodayDate } from '../lib/format';

export default function TransactionsPage() {
  const [tab, setTab] = useState('expense'); // expense | income | transfer
  const [accounts, setAccounts] = useState([]);
  const [pockets, setPockets] = useState([]);
  const [transactions, setTransactions] = useState([]);

  // Filter riwayat
  const [filterMonth, setFilterMonth] = useState('');
  const [filterAccount, setFilterAccount] = useState('');
  const [filterPocket, setFilterPocket] = useState('');
  const [onlyOffBudget, setOnlyOffBudget] = useState(false);
  const [search, setSearch] = useState('');

  // Pola 2 langkah: Pilih Kantong (1..4) -> Pilih Sub-Kantong (1A, 1B, ...)
  const [accountId, setAccountId] = useState('');
  const [pocketId, setPocketId] = useState('');

  // Pola 2 langkah untuk Transfer (Asal & Tujuan)
  const [fromAccountId, setFromAccountId] = useState('');
  const [fromPocketId, setFromPocketId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [toPocketId, setToPocketId] = useState('');

  const [amount, setAmount] = useState('');
  const [txDate, setTxDate] = useState(getTodayDate());
  const [weekNumber, setWeekNumber] = useState('');
  const [isOffBudget, setIsOffBudget] = useState(false);
  const [offBudgetCategory, setOffBudgetCategory] = useState('');
  const [description, setDescription] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  function getSubPocketsForAccount(accId) {
    return pockets.filter(
      (p) => String(p.account_id) === String(accId) && (!p.has_children || Number(p.current_balance) > 0)
    );
  }

  async function loadMaster() {
    const [aRes, pRes] = await Promise.all([apiRequest('/pockets/accounts'), apiRequest('/pockets')]);
    const aList = (aRes.accounts || []).filter((a) => Number(a.is_active) === 1);
    const pList = pRes.pockets || [];
    setAccounts(aList);
    setPockets(pList);

    if (aList.length > 0 && !accountId) {
      const firstAcc = String(aList[0].id);
      setAccountId(firstAcc);
      const subs = pList.filter((p) => String(p.account_id) === firstAcc && (!p.has_children || Number(p.current_balance) > 0));
      if (subs.length > 0) setPocketId(String(subs[0].id));

      setFromAccountId(firstAcc);
      if (subs.length > 0) setFromPocketId(String(subs[0].id));

      const lastAcc = String(aList[aList.length - 1].id);
      setToAccountId(lastAcc);
      const toSubs = pList.filter((p) => String(p.account_id) === lastAcc && (!p.has_children || Number(p.current_balance) > 0));
      if (toSubs.length > 0) setToPocketId(String(toSubs[toSubs.length - 1].id));
    }
  }

  async function loadTransactions() {
    const params = new URLSearchParams();
    if (filterMonth) params.set('month', filterMonth);
    if (filterAccount) params.set('account_id', filterAccount);
    if (filterPocket) params.set('pocket_id', filterPocket);
    if (onlyOffBudget) params.set('only_off_budget', 'true');
    if (search) params.set('search', search);
    params.set('limit', '80');
    const res = await apiRequest(`/transactions?${params.toString()}`);
    setTransactions(res.transactions || []);
  }

  useEffect(() => {
    loadMaster().catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    loadTransactions().catch((e) => setError(e.message));
  }, [filterMonth, filterAccount, filterPocket, onlyOffBudget, search]);

  const subPockets = useMemo(() => getSubPocketsForAccount(accountId), [pockets, accountId]);
  const fromSubPockets = useMemo(() => getSubPocketsForAccount(fromAccountId), [pockets, fromAccountId]);
  const toSubPockets = useMemo(() => getSubPocketsForAccount(toAccountId), [pockets, toAccountId]);

  const filterSubPockets = useMemo(
    () => (filterAccount ? pockets.filter((p) => String(p.account_id) === String(filterAccount)) : pockets),
    [pockets, filterAccount]
  );

  function handleSelectAccount(nextAccId) {
    setAccountId(nextAccId);
    const subs = getSubPocketsForAccount(nextAccId);
    setPocketId(subs.length > 0 ? String(subs[0].id) : '');
  }

  function handleSelectFromAccount(nextAccId) {
    setFromAccountId(nextAccId);
    const subs = getSubPocketsForAccount(nextAccId);
    setFromPocketId(subs.length > 0 ? String(subs[0].id) : '');
  }

  function handleSelectToAccount(nextAccId) {
    setToAccountId(nextAccId);
    const subs = getSubPocketsForAccount(nextAccId);
    setToPocketId(subs.length > 0 ? String(subs[0].id) : '');
  }

  function quickPickPocket(p) {
    setAccountId(String(p.account_id));
    setPocketId(String(p.id));
    setFromAccountId(String(p.account_id));
    setFromPocketId(String(p.id));
  }

  const selectedPocket = pockets.find((p) => String(p.id) === String(pocketId));
  const isKitchenPocket = selectedPocket?.code === '1D' || Number(selectedPocket?.weekly_budget || 0) > 0;

  async function handleSubmit(e) {
    e.preventDefault();
    setMessage('');
    setError('');
    setSubmitting(true);
    try {
      let res;
      if (tab === 'expense') {
        res = await apiRequest('/transactions/expense', {
          method: 'POST',
          body: JSON.stringify({
            pocket_id: Number(pocketId),
            amount: Number(amount),
            tx_date: txDate,
            week_number: isKitchenPocket && weekNumber ? Number(weekNumber) : null,
            is_off_budget: isOffBudget,
            off_budget_category: isOffBudget ? offBudgetCategory : '',
            description,
          }),
        });
      } else if (tab === 'income') {
        res = await apiRequest('/transactions/income', {
          method: 'POST',
          body: JSON.stringify({
            pocket_id: Number(pocketId),
            amount: Number(amount),
            tx_date: txDate,
            description: description || 'Tambahan Dana Sub-Kantong',
          }),
        });
      } else {
        res = await apiRequest('/transactions/transfer', {
          method: 'POST',
          body: JSON.stringify({
            from_pocket_id: Number(fromPocketId),
            to_pocket_id: Number(toPocketId),
            amount: Number(amount),
            tx_date: txDate,
            description: description || 'Mutasi antar sub-kantong',
          }),
        });
      }

      setMessage(res.message);
      setAmount('');
      setDescription('');
      setIsOffBudget(false);
      setOffBudgetCategory('');
      await Promise.all([loadMaster(), loadTransactions()]);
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
          <h1 className="page-title">Transaksi & Mutasi Kantong</h1>
          <p className="page-subtitle">
            Pilih <strong>Kantong Utama (1, 2, 3, 4)</strong> lalu pilih <strong>Sub-Kantongnya (1A, 1B, ...)</strong> untuk mencatat pengeluaran, tambah dana, atau transfer.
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

      <div className="grid-2" style={{ alignItems: 'start', marginBottom: 22 }}>
        <form className="card" onSubmit={handleSubmit}>
          <div className="tabs">
            <button type="button" className={`tab-btn${tab === 'expense' ? ' active' : ''}`} onClick={() => setTab('expense')}>
              <ArrowDownCircle size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              Pengeluaran
            </button>
            <button type="button" className={`tab-btn${tab === 'income' ? ' active' : ''}`} onClick={() => setTab('income')}>
              <ArrowUpCircle size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              Tambah Dana
            </button>
            <button type="button" className={`tab-btn${tab === 'transfer' ? ' active' : ''}`} onClick={() => setTab('transfer')}>
              <ArrowLeftRight size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              Transfer
            </button>
          </div>

          {tab !== 'transfer' ? (
            <>
              <div className="field">
                <label>1. Pilih Kantong Utama (1, 2, 3, 4)</label>
                <select className="select" value={accountId} onChange={(e) => handleSelectAccount(e.target.value)} required>
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({acc.bank_label}) — Saldo: {formatRupiah(acc.total_balance)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>2. Pilih Sub-Kantong ({subPockets.length} tersedia di kantong ini)</label>
                <select className="select" value={pocketId} onChange={(e) => setPocketId(e.target.value)} required>
                  {subPockets.length === 0 ? (
                    <option value="">-- Tidak ada sub-kantong di kantong ini --</option>
                  ) : (
                    subPockets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.parent_pocket_id ? '↳ ' : ''}
                        {p.code} — {p.name} (Saldo: {formatRupiah(p.current_balance)})
                      </option>
                    ))
                  )}
                </select>
                {selectedPocket && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: '8px 11px',
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: 9,
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 12.5,
                    }}
                  >
                    <span>
                      Saldo <strong>{selectedPocket.code} {selectedPocket.name}</strong>
                    </span>
                    <span className="mono" style={{ fontWeight: 800, color: '#0f766e' }}>
                      {formatRupiah(selectedPocket.current_balance)}
                    </span>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="grid-2">
              <div style={{ background: '#f8fafc', padding: 12, borderRadius: 10, border: '1px solid #e2e8f0', marginBottom: 14 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: '#be123c', marginBottom: 8 }}>DARI (ASAL)</div>
                <div className="field">
                  <label>1. Kantong Asal</label>
                  <select className="select" value={fromAccountId} onChange={(e) => handleSelectFromAccount(e.target.value)}>
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>{acc.name}</option>
                    ))}
                  </select>
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>2. Sub-Kantong Asal</label>
                  <select className="select" value={fromPocketId} onChange={(e) => setFromPocketId(e.target.value)}>
                    {fromSubPockets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} — {p.name} ({formatRupiah(p.current_balance)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ background: '#f8fafc', padding: 12, borderRadius: 10, border: '1px solid #e2e8f0', marginBottom: 14 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: '#0f766e', marginBottom: 8 }}>KE (TUJUAN)</div>
                <div className="field">
                  <label>1. Kantong Tujuan</label>
                  <select className="select" value={toAccountId} onChange={(e) => handleSelectToAccount(e.target.value)}>
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>{acc.name}</option>
                    ))}
                  </select>
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>2. Sub-Kantong Tujuan</label>
                  <select className="select" value={toPocketId} onChange={(e) => setToPocketId(e.target.value)}>
                    {toSubPockets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} — {p.name} ({formatRupiah(p.current_balance)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          <div className="grid-2">
            <div className="field">
              <label>Nominal (Rp)</label>
              <input
                type="number"
                className="input mono"
                min={100}
                step={100}
                placeholder="Contoh: 350000"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>Tanggal</label>
              <input type="date" className="input" value={txDate} onChange={(e) => setTxDate(e.target.value)} required />
            </div>
          </div>

          {tab === 'expense' && isKitchenPocket && (
            <div className="field">
              <label>Minggu Belanja Dapur (±Rp350.000/minggu)</label>
              <select className="select" value={weekNumber} onChange={(e) => setWeekNumber(e.target.value)}>
                <option value="">-- Pilih Minggu (Opsional) --</option>
                <option value="1">Minggu ke-1</option>
                <option value="2">Minggu ke-2</option>
                <option value="3">Minggu ke-3</option>
                <option value="4">Minggu ke-4</option>
              </select>
            </div>
          )}

          {tab === 'expense' && (
            <div
              style={{
                background: isOffBudget ? '#fffbeb' : '#f8fafc',
                border: isOffBudget ? '1px solid #fcd34d' : '1px solid #e2e8f0',
                borderRadius: 10,
                padding: '10px 12px',
                marginBottom: 14,
              }}
            >
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={isOffBudget}
                  onChange={(e) => {
                    setIsOffBudget(e.target.checked);
                    if (!e.target.checked) setOffBudgetCategory('');
                  }}
                />
                <span>Belanja tidak sesuai pos sub-kantong</span>
              </label>

              {isOffBudget && (
                <div className="field" style={{ marginTop: 10, marginBottom: 0 }}>
                  <label>Isi Kategori Belanja (Di Luar Pos)</label>
                  <datalist id="off-budget-suggestions">
                    <option value="Kebutuhan Medis / Obat" />
                    <option value="Keperluan Anak Mendadak" />
                    <option value="Tamu / Sosial Mendadak" />
                    <option value="Perbaikan Darurat" />
                    <option value="Transportasi Lain" />
                    <option value="Belanja Lainnya" />
                  </datalist>
                  <input
                    list="off-budget-suggestions"
                    className="input"
                    placeholder="Contoh: Obat anak / Tamu mendadak / Servis dadakan"
                    value={offBudgetCategory}
                    onChange={(e) => setOffBudgetCategory(e.target.value)}
                    required
                  />
                </div>
              )}
            </div>
          )}

          <div className="field">
            <label>Keterangan</label>
            <input
              className="input"
              placeholder={
                tab === 'expense'
                  ? 'Contoh: Belanja sayur & lauk minggu ke-1 / Isi Pertalite Vario'
                  : 'Keterangan transaksi'
              }
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required={tab === 'expense'}
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%' }}
            disabled={submitting || (tab !== 'transfer' && !pocketId)}
          >
            {submitting
              ? 'Menyimpan...'
              : tab === 'expense'
              ? 'Simpan Pengeluaran'
              : tab === 'income'
              ? 'Simpan Tambahan Dana'
              : 'Proses Transfer Sub-Kantong'}
          </button>
        </form>

        {/* Ringkasan Saldo Dikelompokkan Per Kantong Utama (1, 2, 3, 4) */}
        <div className="card">
          <h3 style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 800 }}>Saldo Kantong & Sub-Kantong</h3>
          <p style={{ margin: '0 0 12px', fontSize: 12, color: '#64748b' }}>
            Klik salah satu sub-kantong untuk langsung memilihnya di formulir transaksi.
          </p>
          <div style={{ maxHeight: 490, overflowY: 'auto', display: 'grid', gap: 14 }}>
            {accounts.map((acc) => {
              const items = getSubPocketsForAccount(acc.id);
              return (
                <div key={acc.id} style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 13.5, color: acc.color || '#0f766e' }}>{acc.name}</div>
                      <div style={{ fontSize: 11, color: '#64748b' }}>{acc.bank_label}</div>
                    </div>
                    <div className="mono" style={{ fontWeight: 800, fontSize: 13.5 }}>
                      {formatRupiah(acc.total_balance)}
                    </div>
                  </div>
                  <div style={{ display: 'grid', gap: 6 }}>
                    {items.map((p) => {
                      const active = String(p.id) === String(pocketId);
                      return (
                        <div
                          key={p.id}
                          onClick={() => quickPickPocket(p)}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '7px 10px',
                            border: active ? `1.5px solid ${acc.color || '#0f766e'}` : '1px solid #e2e8f0',
                            background: active ? '#f0fdfa' : '#fff',
                            borderRadius: 9,
                            cursor: 'pointer',
                          }}
                        >
                          <div style={{ fontSize: 13, fontWeight: 600 }}>
                            <span className="badge badge-slate" style={{ marginRight: 6 }}>{p.code}</span>
                            {p.name}
                          </div>
                          <div className="mono" style={{ fontWeight: 700, fontSize: 13 }}>
                            {formatRupiah(p.current_balance)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Ledger Riwayat */}
      <div className="card">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Buku Kas & Riwayat Mutasi</h3>
          <div className="filter-bar">
            <div className="filter-control" style={{ position: 'relative', width: 185 }}>
              <Search size={15} style={{ position: 'absolute', left: 10, top: 11, color: '#94a3b8' }} />
              <input
                className="input"
                style={{ paddingLeft: 32 }}
                placeholder="Cari keterangan..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="select filter-control"
              style={{ width: 205 }}
              value={filterAccount}
              onChange={(e) => {
                setFilterAccount(e.target.value);
                setFilterPocket('');
              }}
            >
              <option value="">Semua Kantong Utama</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>{acc.name}</option>
              ))}
            </select>
            <select className="select filter-control" style={{ width: 210 }} value={filterPocket} onChange={(e) => setFilterPocket(e.target.value)}>
              <option value="">Semua Sub-Kantong</option>
              {filterSubPockets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
            <input
              type="month"
              className="input filter-control"
              style={{ width: 155 }}
              value={filterMonth}
              onChange={(e) => setFilterMonth(e.target.value)}
            />
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, padding: '0 6px', cursor: 'pointer' }}>
              <input type="checkbox" checked={onlyOffBudget} onChange={(e) => setOnlyOffBudget(e.target.checked)} />
              Hanya Di Luar Pos
            </label>
            {(filterMonth || filterAccount || filterPocket || onlyOffBudget || search) && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setFilterMonth('');
                  setFilterAccount('');
                  setFilterPocket('');
                  setOnlyOffBudget(false);
                  setSearch('');
                }}
              >
                Reset
              </button>
            )}
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Sub-Kantong</th>
                <th>Kantong / Bank</th>
                <th>Jenis</th>
                <th>Keterangan</th>
                <th style={{ textAlign: 'right' }}>Nominal</th>
                <th style={{ textAlign: 'right' }}>Saldo Akhir</th>
              </tr>
            </thead>
            <tbody>
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: '#64748b', padding: 24 }}>
                    Tidak ada transaksi sesuai filter
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => {
                  const isIn = ['allocation', 'income', 'transfer_in'].includes(tx.tx_type);
                  return (
                    <tr key={tx.id}>
                      <td className="mono" style={{ fontSize: 12.5 }}>{tx.tx_date}</td>
                      <td>
                        <strong>{tx.pocket_code}</strong> {tx.pocket_name}
                      </td>
                      <td><span className="badge badge-slate">{tx.bank_label}</span></td>
                      <td>
                        <span className={`badge ${isIn ? 'badge-green' : 'badge-red'}`}>{tx.tx_type}</span>
                      </td>
                      <td>
                        {tx.description}
                        {tx.week_number && <span className="badge badge-blue" style={{ marginLeft: 6 }}>Minggu {tx.week_number}</span>}
                        {tx.category_tag && tx.category_tag.startsWith('Di Luar Pos:') && (
                          <span className="badge badge-amber" style={{ marginLeft: 6 }}>{tx.category_tag}</span>
                        )}
                      </td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: isIn ? '#15803d' : '#be123c' }}>
                        {isIn ? '+' : '-'}{formatRupiah(tx.amount)}
                      </td>
                      <td className="mono" style={{ textAlign: 'right' }}>{formatRupiah(tx.balance_after)}</td>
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
