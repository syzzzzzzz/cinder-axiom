const test = require('node:test');
const assert = require('node:assert/strict');
const { PARTS } = require('../.test-build/gameplay/ModularWeapons');

test('English is opt-in and the shell and workbench use display-only translations', () => {
  global.location = { search: '?skipBench=1&lang=en' };
  try {
    const { readLocale, locale } = require('../.test-build/i18n/locale');
    const { t, term } = require('../.test-build/i18n/messages');
    const { rigLabel } = require('../.test-build/i18n/rig');
    assert.equal(readLocale(''), 'zh-CN');
    assert.equal(readLocale('?lang=unknown'), 'zh-CN');
    assert.equal(locale, 'en');
    assert.equal(t('开始下潜'), 'Start descent');
    assert.equal(t('保存配方'), 'Save recipe');
    assert.equal(term('constructor'), 'constructor');
    assert.equal(term('新配方 1'), '新配方 1');
    for (const part of Object.values(PARTS)) {
      assert.notEqual(term(part.name), part.name);
      assert.notEqual(term(part.hint), part.hint);
    }
    const rig = Object.freeze({ CHASSIS: 'jet', FIELD_MOD: 'flux', PAYLOAD: 'oil', COUPLER: 'twin' });
    assert.equal(rigLabel(rig, ''), 'Jet · Oil Flux');
  } finally {
    delete global.location;
  }
});
