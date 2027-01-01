const test = require('node:test');
const assert = require('node:assert/strict');
const { getNowInTimezone, isScheduleDueToday, runDueSchedules } = require('../src/services/waScheduler');

test('isScheduleDueToday evaluates weekly, monthly, and bill schedules accurately', () => {
  const sundayMorning = getNowInTimezone(new Date('2027-01-03T01:30:00Z'), 'Asia/Jakarta'); // 2027-01-03 08:30 WIB (Sunday)
  assert.equal(sundayMorning.dayOfWeek, 0);
  assert.equal(sundayMorning.hour, 8);

  assert.equal(
    isScheduleDueToday({ schedule_type: 'weekly_kitchen', run_day: 0, run_hour: 8, run_minute: 0 }, sundayMorning),
    true
  );
  assert.equal(
    isScheduleDueToday({ schedule_type: 'weekly_kitchen', run_day: 0, run_hour: 19, run_minute: 0 }, sundayMorning),
    false
  );
  assert.equal(
    isScheduleDueToday({ schedule_type: 'monthly_salary', run_day: 3, run_hour: 8, run_minute: 0 }, sundayMorning),
    true
  );
  assert.equal(
    isScheduleDueToday({ schedule_type: 'bill_due', run_hour: 7, run_minute: 0 }, sundayMorning),
    true
  );
});

test('runDueSchedules sends upcoming H-3 bill reminder when WA is ready', async () => {
  const sentMessages = [];
  const updatedStatuses = [];
  const fakePool = {
    async query(sql, params = []) {
      const s = sql.trim();
      if (s.startsWith('SELECT is_enabled FROM wa_settings')) return [[{ is_enabled: 1 }]];
      if (s.startsWith('SELECT target_numbers FROM wa_settings')) return [[{ target_numbers: '6281200000001' }]];
      if (s.includes('FROM wa_schedules s')) {
        return [[{
          id: 1,
          user_id: 1,
          title: 'Tagihan H-3',
          schedule_type: 'bill_due',
          recipient_phone: '628129999999',
          phone_wa: '628129999999',
          full_name: 'Ravi',
          run_hour: 8,
          run_minute: 0,
          days_before_due: 3,
          is_active: 1,
        }]];
      }
      if (s.includes('FROM bill_items b')) {
        return [[{
          id: 10,
          name: 'Listrik PLN',
          estimated_amount: 175000,
          due_day: 5,
          last_paid_month: null,
          pocket_code: '1A',
          pocket_name: 'Tagihan Wajib',
          current_balance: 450000,
        }]];
      }
      if (s.startsWith('UPDATE wa_schedules SET last_run_date')) {
        updatedStatuses.push(params);
        return [{ affectedRows: 1 }];
      }
      return [[]];
    },
  };

  const fakeWa = {
    getStatus: () => ({ state: 'ready' }),
    async sendMessage(_pool, payload) {
      sentMessages.push(payload);
      return { ok: true, results: [{ status: 'sent' }] };
    },
  };

  const fixedNow = new Date('2027-01-03T02:00:00Z'); // 09:00 WIB on 2027-01-03 (due_day 5 is within H-3!)
  const res = await runDueSchedules(fakePool, fakeWa, { now: fixedNow, timeZone: 'Asia/Jakarta' });
  assert.equal(res.executed, 1);
  assert.equal(sentMessages.length, 1);
  assert.match(sentMessages[0].message, /Listrik PLN/);
  assert.equal(updatedStatuses[0][1], 'sent');
});
