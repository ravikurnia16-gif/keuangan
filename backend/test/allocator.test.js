const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateAutoSplit } = require('../src/services/allocator');

const SAMPLE_POCKETS = [
  { id: 1, parent_pocket_id: null, code: '1A', name: 'Tagihan Wajib', category_group: 'Dana Operasional Bulanan', account_id: 1, account_name: 'BSI/SeaBank', monthly_allocation: 450000, priority: 1, sort_order: 1, is_surplus_target: 0, is_active: 1 },
  { id: 2, parent_pocket_id: null, code: '1B', name: 'BBM 2 Motor', category_group: 'Dana Operasional Bulanan', account_id: 1, account_name: 'BSI/SeaBank', monthly_allocation: 400000, priority: 2, sort_order: 2, is_surplus_target: 0, is_active: 1 },
  { id: 3, parent_pocket_id: null, code: '1C', name: 'Susu', category_group: 'Dana Operasional Bulanan', account_id: 1, account_name: 'BSI/SeaBank', monthly_allocation: 110000, priority: 3, sort_order: 3, is_surplus_target: 0, is_active: 1 },
  { id: 4, parent_pocket_id: null, code: '1D', name: 'Kebutuhan Dapur', category_group: 'Dana Operasional Bulanan', account_id: 1, account_name: 'BSI/SeaBank', monthly_allocation: 1400000, priority: 4, sort_order: 4, is_surplus_target: 0, is_active: 1 },
  { id: 5, parent_pocket_id: null, code: '1E', name: 'Zakat, Infak, Sosial', category_group: 'Dana Operasional Bulanan', account_id: 1, account_name: 'BSI/SeaBank', monthly_allocation: 75000, priority: 5, sort_order: 5, is_surplus_target: 0, is_active: 1 },
  { id: 6, parent_pocket_id: null, code: '1F', name: 'Pegangan Pribadi', category_group: 'Dana Operasional Bulanan', account_id: 1, account_name: 'BSI/SeaBank', monthly_allocation: 450000, priority: 6, sort_order: 6, is_surplus_target: 0, is_active: 1 },
  { id: 7, parent_pocket_id: null, code: '2A', name: 'Tabungan Pendidikan Anak', category_group: 'Tabungan Pendidikan Anak', account_id: 2, account_name: 'BSI 2', monthly_allocation: 650000, priority: 7, sort_order: 7, is_surplus_target: 0, is_active: 1 },
  { id: 8, parent_pocket_id: null, code: '3A', name: 'Perawatan Motor dan Pajak', category_group: 'Dana Tahunan dan Aset', account_id: 3, account_name: 'NAGARI', monthly_allocation: 225000, priority: 8, sort_order: 8, is_surplus_target: 0, is_active: 1 },
  { id: 9, parent_pocket_id: null, code: '3B', name: 'Kerusakan Rumah', category_group: 'Dana Tahunan dan Aset', account_id: 3, account_name: 'NAGARI', monthly_allocation: 100000, priority: 9, sort_order: 9, is_surplus_target: 0, is_active: 1 },
  { id: 10, parent_pocket_id: null, code: '3C', name: 'Pulang Kampung', category_group: 'Dana Tahunan dan Aset', account_id: 3, account_name: 'NAGARI', monthly_allocation: 125000, priority: 10, sort_order: 10, is_surplus_target: 0, is_active: 1 },
  { id: 11, parent_pocket_id: null, code: '3D', name: 'Lebaran', category_group: 'Dana Tahunan dan Aset', account_id: 3, account_name: 'NAGARI', monthly_allocation: 125000, priority: 11, sort_order: 11, is_surplus_target: 0, is_active: 1 },
  { id: 12, parent_pocket_id: null, code: '4A', name: 'Lahiran Anak Ketiga', category_group: 'Dana Darurat', account_id: 4, account_name: 'DANA/Jago', monthly_allocation: 300000, priority: 12, sort_order: 12, is_surplus_target: 0, is_active: 1 },
  { id: 13, parent_pocket_id: null, code: '4B', name: 'Dana Darurat Keluarga', category_group: 'Dana Darurat', account_id: 4, account_name: 'DANA/Jago', monthly_allocation: 90000, priority: 13, sort_order: 13, is_surplus_target: 1, is_active: 1 },
];

test('Exact Rp4.500.000 allocates exact nominal to all 13 pockets', () => {
  const res = calculateAutoSplit({ totalAmount: 4500000, pockets: SAMPLE_POCKETS, mode: 'fixed_surplus' });
  assert.equal(res.configured_total, 4500000);
  assert.equal(res.surplus, 0);
  assert.equal(res.shortfall, 0);
  const sum = res.allocations.reduce((s, a) => s + a.allocated_amount, 0);
  assert.equal(sum, 4500000);
  assert.equal(res.allocations.find((a) => a.code === '1D').allocated_amount, 1400000);
  assert.equal(res.allocations.find((a) => a.code === '2A').allocated_amount, 650000);
  assert.equal(res.allocations.find((a) => a.code === '4B').allocated_amount, 90000);
});

test('Surplus Rp5.000.000 puts extra Rp500.000 into surplus target pocket (4B)', () => {
  const res = calculateAutoSplit({ totalAmount: 5000000, pockets: SAMPLE_POCKETS, mode: 'fixed_surplus' });
  assert.equal(res.surplus, 500000);
  assert.equal(res.allocations.find((a) => a.code === '4B').allocated_amount, 590000);
  const sum = res.allocations.reduce((s, a) => s + a.allocated_amount, 0);
  assert.equal(sum, 5000000);
});

test('Deficit Rp3.000.000 prioritizes operational essentials in priority order', () => {
  const res = calculateAutoSplit({ totalAmount: 3000000, pockets: SAMPLE_POCKETS, mode: 'fixed_surplus' });
  assert.equal(res.shortfall, 1500000);
  assert.equal(res.allocations.find((a) => a.code === '1A').allocated_amount, 450000);
  assert.equal(res.allocations.find((a) => a.code === '1D').allocated_amount, 1400000);
  assert.equal(res.allocations.find((a) => a.code === '2A').allocated_amount, 115000);
  assert.equal(res.allocations.find((a) => a.code === '4B').allocated_amount, 0);
  const sum = res.allocations.reduce((s, a) => s + a.allocated_amount, 0);
  assert.equal(sum, 3000000);
});

test('Proportional split distributes odd amounts with exact Rupiah conservation', () => {
  const res = calculateAutoSplit({ totalAmount: 3750123, pockets: SAMPLE_POCKETS, mode: 'proportional' });
  const sum = res.allocations.reduce((s, a) => s + a.allocated_amount, 0);
  assert.equal(sum, 3750123);
});

test('Sub-pockets allocate only to leaf pockets without double counting parent', () => {
  const withSub = [
    { id: 1, parent_pocket_id: null, code: '1A', name: 'Tagihan Wajib', category_group: 'Operasional', account_id: 1, monthly_allocation: 450000, priority: 1, sort_order: 1, is_surplus_target: 0, is_active: 1 },
    { id: 101, parent_pocket_id: 1, code: '1A.1', name: 'Listrik', category_group: 'Operasional', account_id: 1, monthly_allocation: 200000, priority: 1, sort_order: 2, is_surplus_target: 0, is_active: 1 },
    { id: 102, parent_pocket_id: 1, code: '1A.2', name: 'Internet', category_group: 'Operasional', account_id: 1, monthly_allocation: 250000, priority: 2, sort_order: 3, is_surplus_target: 0, is_active: 1 },
  ];
  const res = calculateAutoSplit({ totalAmount: 450000, pockets: withSub, mode: 'fixed_surplus' });
  assert.equal(res.configured_total, 450000);
  assert.equal(res.allocations.length, 2);
  assert.equal(res.allocations.find((a) => a.code === '1A'), undefined);
  assert.equal(res.allocations.find((a) => a.code === '1A.1').allocated_amount, 200000);
  assert.equal(res.allocations.find((a) => a.code === '1A.2').allocated_amount, 250000);
});
