const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizePhoneNumber,
  normalizePhoneDisplay,
  normalizeRecipientString,
  parseRecipientList,
} = require('../src/services/whatsappService');

test('Detects and normalizes all Indonesian & international WA phone formats', () => {
  assert.equal(normalizePhoneNumber('6282282123456'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('+6282282123456'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('+62 822-8212-3456'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('0822-8212-3456'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('0822 82 12 34 56'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('(0822) 8212-3456'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('62082282123456'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('+620822-8212-3456'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('006282282123456'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('82282123456'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('https://wa.me/082282123456'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('6282282123456@s.whatsapp.net'), '6282282123456@c.us');
  assert.equal(normalizePhoneNumber('120363022222222222@g.us'), '120363022222222222@g.us');
  assert.equal(normalizePhoneNumber('1234'), null);
  assert.equal(normalizePhoneDisplay('0822-8212 3456'), '6282282123456');
});

test('Parses and deduplicates multi-format recipient lists separated by comma, semicolon, or newline', () => {
  const input = '0822-8212-3456; +62 822 8212 3456\n+62 812-3456-7890, 81398765432';
  const list = parseRecipientList(input);
  assert.equal(list.length, 3);
  assert.equal(
    normalizeRecipientString(input),
    '6282282123456, 6281234567890, 6281398765432'
  );
});
