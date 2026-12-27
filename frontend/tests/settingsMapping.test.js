import test from 'node:test';
import assert from 'node:assert/strict';

import { toSettings, toBrandingPayload } from '../src/services/settingsMapping.js';

test('settings come from the tenant name and its branding', () => {
  assert.deepEqual(
    toSettings({ slug: 'acme', name: 'Acme', status: 'active', branding: { primaryColor: '#0d9488', logoUrl: 'https://x.test/l.png' } }),
    { name: 'Acme', logoUrl: 'https://x.test/l.png', primaryColor: '#0d9488' }
  );
});

test('a tenant without branding gives empty branding fields, not undefined', () => {
  assert.deepEqual(toSettings({ slug: 'acme', name: 'Acme', status: 'active' }), { name: 'Acme', logoUrl: '', primaryColor: '' });
  assert.deepEqual(toSettings({ name: 'Acme', branding: { primaryColor: '#0d9488', logoUrl: null } }), { name: 'Acme', logoUrl: '', primaryColor: '#0d9488' });
  assert.deepEqual(toSettings(undefined), { name: '', logoUrl: '', primaryColor: '' });
});

test('the branding sent to the server has only the colour and the logo', () => {
  const payload = toBrandingPayload({ name: 'Ignored', logoUrl: ' https://x.test/l.png ', primaryColor: ' #0D9488 ' });
  assert.deepEqual(payload, { primaryColor: '#0d9488', logoUrl: 'https://x.test/l.png' });
});

test('an empty logo is sent as null, meaning "no logo"', () => {
  assert.deepEqual(toBrandingPayload({ logoUrl: '   ', primaryColor: '#0d9488' }), { primaryColor: '#0d9488', logoUrl: null });
  assert.deepEqual(toBrandingPayload({ primaryColor: '#0d9488' }), { primaryColor: '#0d9488', logoUrl: null });
});