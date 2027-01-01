/**
 * Mesin Pembagian Otomatis Dana Bulanan ke Beberapa Kantong & Sub-Kantong
 *
 * Aturan Sub-Kantong:
 * - Jika sebuah kantong induk memiliki sub-kantong aktif (parent_pocket_id menunjuk ke kantong tersebut),
 *   maka alokasi otomatis hanya dibagikan ke kantong daun (leaf pockets) agar tidak terjadi penghitungan ganda.
 *
 * Mendukung 3 skema:
 * 1. fixed_surplus (Default):
 *    - Setiap kantong daun aktif memperoleh nominal tetap sesuai `monthly_allocation`.
 *    - Jika total_amount > total_konfigurasi: sisa otomatis masuk ke kantong penerima surplus.
 *    - Jika total_amount < total_konfigurasi: dana dibagi berurutan berdasarkan `priority`.
 * 2. proportional:
 *    - Dana dibagi proporsional mengikuti bobot persentase masing-masing kantong.
 * 3. custom:
 *    - Menggunakan nominal manual per kantong yang dikirim oleh user, dengan validasi total.
 */

function getLeafPockets(pockets) {
  const active = pockets.filter((p) => Number(p.is_active) === 1);
  const parentIdsWithChildren = new Set(
    active.filter((p) => p.parent_pocket_id !== null && p.parent_pocket_id !== undefined).map((p) => Number(p.parent_pocket_id))
  );

  const byId = new Map(active.map((p) => [Number(p.id), p]));

  return active
    .filter((p) => !parentIdsWithChildren.has(Number(p.id)))
    .map((p) => ({
      ...p,
      parent_name: p.parent_pocket_id ? byId.get(Number(p.parent_pocket_id))?.name || null : null,
      parent_code: p.parent_pocket_id ? byId.get(Number(p.parent_pocket_id))?.code || null : null,
    }))
    .sort((a, b) => {
      const pDiff = Number(a.priority || 999) - Number(b.priority || 999);
      if (pDiff !== 0) return pDiff;
      return Number(a.sort_order || 999) - Number(b.sort_order || 999);
    });
}

function pickSurplusPocket(leafPockets, surplusPocketId) {
  if (surplusPocketId) {
    const explicit = leafPockets.find((p) => Number(p.id) === Number(surplusPocketId));
    if (explicit) return explicit;
  }
  const flagged = leafPockets.find((p) => Number(p.is_surplus_target) === 1);
  if (flagged) return flagged;
  return leafPockets[leafPockets.length - 1] || null;
}

function mapBaseAllocation(p, allocated, surplusReceiver, surplusAdded = 0) {
  const target = Number(p.monthly_allocation || 0);
  return {
    pocket_id: p.id,
    parent_pocket_id: p.parent_pocket_id || null,
    parent_code: p.parent_code || null,
    parent_name: p.parent_name || null,
    code: p.code,
    name: p.name,
    category_group: p.category_group,
    account_id: p.account_id,
    account_name: p.account_name || '',
    bank_label: p.bank_label || '',
    target_monthly: target,
    allocated_amount: allocated,
    diff_from_target: allocated - target,
    is_surplus_receiver: surplusReceiver ? Number(p.id) === Number(surplusReceiver.id) : false,
    surplus_added: surplusAdded,
  };
}

function calculateAutoSplit({ totalAmount, pockets, mode = 'fixed_surplus', surplusPocketId = null, customAllocations = null }) {
  const numericTotal = Math.round(Number(totalAmount || 0));
  if (!Number.isFinite(numericTotal) || numericTotal <= 0) {
    throw new Error('Total uang bulanan harus lebih dari Rp0');
  }

  const activePockets = getLeafPockets(pockets);
  if (activePockets.length === 0) {
    throw new Error('Tidak ada kantong aktif untuk menerima alokasi. Tambahkan kantong terlebih dahulu di Pengaturan.');
  }

  const configuredTotal = activePockets.reduce((sum, p) => sum + Number(p.monthly_allocation || 0), 0);
  const surplusReceiver = pickSurplusPocket(activePockets, surplusPocketId);

  if (mode === 'custom') {
    if (!Array.isArray(customAllocations) || customAllocations.length === 0) {
      throw new Error('Mode custom memerlukan daftar nominal alokasi per kantong');
    }

    const customMap = new Map();
    for (const item of customAllocations) {
      const amt = Math.round(Number(item.allocated_amount || 0));
      if (!Number.isFinite(amt) || amt < 0) {
        throw new Error('Nominal alokasi tidak boleh negatif');
      }
      customMap.set(Number(item.pocket_id), amt);
    }

    const allocations = activePockets.map((p) => {
      const allocated = customMap.has(Number(p.id)) ? customMap.get(Number(p.id)) : 0;
      return mapBaseAllocation(p, allocated, surplusReceiver, 0);
    });

    const allocatedSum = allocations.reduce((sum, item) => sum + item.allocated_amount, 0);
    if (allocatedSum !== numericTotal) {
      throw new Error(`Total alokasi custom (Rp${allocatedSum.toLocaleString('id-ID')}) harus sama dengan total pemasukan (Rp${numericTotal.toLocaleString('id-ID')})`);
    }

    return {
      total_amount: numericTotal,
      configured_total: configuredTotal,
      mode: 'custom',
      surplus: Math.max(0, numericTotal - configuredTotal),
      shortfall: Math.max(0, configuredTotal - numericTotal),
      allocations,
    };
  }

  if (mode === 'proportional') {
    if (configuredTotal <= 0) {
      throw new Error('Total konfigurasi anggaran kantong masih Rp0. Atur nominal anggaran di Pengaturan atau gunakan mode Custom.');
    }

    let runningSum = 0;
    const allocations = activePockets.map((p) => {
      const target = Number(p.monthly_allocation || 0);
      const raw = Math.floor((numericTotal * target) / configuredTotal);
      runningSum += raw;
      return mapBaseAllocation(p, raw, surplusReceiver, 0);
    });

    const remainder = numericTotal - runningSum;
    if (remainder !== 0 && allocations.length > 0) {
      const receiverIdx = surplusReceiver
        ? allocations.findIndex((a) => Number(a.pocket_id) === Number(surplusReceiver.id))
        : allocations.length - 1;
      const targetIdx = receiverIdx >= 0 ? receiverIdx : allocations.length - 1;
      allocations[targetIdx].allocated_amount += remainder;
      allocations[targetIdx].diff_from_target = allocations[targetIdx].allocated_amount - allocations[targetIdx].target_monthly;
      allocations[targetIdx].surplus_added = remainder;
    }

    const sortMap = new Map(activePockets.map((p) => [Number(p.id), Number(p.sort_order || 999)]));
    allocations.sort((a, b) => (sortMap.get(a.pocket_id) || 999) - (sortMap.get(b.pocket_id) || 999));

    return {
      total_amount: numericTotal,
      configured_total: configuredTotal,
      mode: 'proportional',
      surplus: Math.max(0, numericTotal - configuredTotal),
      shortfall: Math.max(0, configuredTotal - numericTotal),
      allocations,
    };
  }

  // Default: fixed_surplus
  let remaining = numericTotal;
  const allocations = activePockets.map((p) => {
    const target = Number(p.monthly_allocation || 0);
    const give = Math.min(remaining, target);
    remaining -= give;
    return mapBaseAllocation(p, give, surplusReceiver, 0);
  });

  if (remaining > 0 && allocations.length > 0) {
    const receiverIdx = surplusReceiver
      ? allocations.findIndex((a) => Number(a.pocket_id) === Number(surplusReceiver.id))
      : allocations.length - 1;
    const targetIdx = receiverIdx >= 0 ? receiverIdx : allocations.length - 1;
    allocations[targetIdx].allocated_amount += remaining;
    allocations[targetIdx].diff_from_target = allocations[targetIdx].allocated_amount - allocations[targetIdx].target_monthly;
    allocations[targetIdx].surplus_added = remaining;
    remaining = 0;
  }

  const sortMap = new Map(activePockets.map((p) => [Number(p.id), Number(p.sort_order || 999)]));
  allocations.sort((a, b) => (sortMap.get(a.pocket_id) || 999) - (sortMap.get(b.pocket_id) || 999));

  return {
    total_amount: numericTotal,
    configured_total: configuredTotal,
    mode: 'fixed_surplus',
    surplus: Math.max(0, numericTotal - configuredTotal),
    shortfall: Math.max(0, configuredTotal - numericTotal),
    allocations,
  };
}

function formatRupiah(value) {
  return `Rp${Math.round(Number(value || 0)).toLocaleString('id-ID')}`;
}

module.exports = {
  calculateAutoSplit,
  getLeafPockets,
  formatRupiah,
};
