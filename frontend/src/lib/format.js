export function formatRupiah(amount) {
  const num = Math.round(Number(amount || 0));
  const prefix = num < 0 ? '-Rp' : 'Rp';
  return `${prefix}${Math.abs(num).toLocaleString('id-ID')}`;
}

export function formatShortRupiah(amount) {
  const num = Number(amount || 0);
  if (Math.abs(num) >= 1000000) {
    return `Rp${(num / 1000000).toFixed(2).replace(/\.00$/, '')} jt`;
  }
  if (Math.abs(num) >= 1000) {
    return `Rp${Math.round(num / 1000)} rb`;
  }
  return formatRupiah(num);
}

export function getCurrentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function getTodayDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
