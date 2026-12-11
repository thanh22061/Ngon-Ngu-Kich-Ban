const test = require('node:test');
const assert = require('node:assert/strict');

const {
  verifyGoogleIdToken,
  verifyGoogleAccessToken,
  resolveGoogleIdentity,
} = require('../src/utils/googleAuth');

test('verifyGoogleIdToken returns profile for a verified Google token', async () => {
  const fakeClient = {
    async verifyIdToken({ idToken, audience }) {
      assert.equal(idToken, 'valid-token');
      assert.equal(audience, 'client.apps.googleusercontent.com');
      return {
        getPayload: () => ({
          email: 'user@gmail.com',
          email_verified: true,
          name: 'Google User',
          picture: 'https://example.com/a.png',
        }),
      };
    },
  };

  const profile = await verifyGoogleIdToken('valid-token', {
    clientId: 'client.apps.googleusercontent.com',
    client: fakeClient,
  });

  assert.deepEqual(profile, {
    email: 'user@gmail.com',
    fullName: 'Google User',
    avatar: 'https://example.com/a.png',
  });
});

test('verifyGoogleIdToken rejects when GOOGLE_CLIENT_ID is missing', async () => {
  await assert.rejects(
    () => verifyGoogleIdToken('token', { clientId: '', client: {} }),
    (err) => err.statusCode === 400
  );
});

test('verifyGoogleIdToken rejects invalid or expired tokens', async () => {
  const fakeClient = {
    async verifyIdToken() {
      throw new Error('bad token');
    },
  };

  await assert.rejects(
    () => verifyGoogleIdToken('bad', { clientId: 'client', client: fakeClient }),
    (err) => err.statusCode === 401
  );
});

test('verifyGoogleIdToken rejects unverified Google email', async () => {
  const fakeClient = {
    async verifyIdToken() {
      return { getPayload: () => ({ email: 'user@gmail.com', email_verified: false }) };
    },
  };

  await assert.rejects(
    () => verifyGoogleIdToken('token', { clientId: 'client', client: fakeClient }),
    (err) => err.statusCode === 401
  );
});

test('verifyGoogleAccessToken returns profile from Google userinfo', async () => {
  const fakeFetch = async (url, options) => {
    assert.match(url, /oauth2\/v3\/userinfo/);
    assert.equal(options.headers.Authorization, 'Bearer valid-access');
    return {
      ok: true,
      async json() {
        return {
          email: 'token@gmail.com',
          email_verified: true,
          name: 'Token User',
          picture: 'https://example.com/t.png',
        };
      },
    };
  };

  const profile = await verifyGoogleAccessToken('valid-access', { fetch: fakeFetch });

  assert.deepEqual(profile, {
    email: 'token@gmail.com',
    fullName: 'Token User',
    avatar: 'https://example.com/t.png',
  });
});

test('verifyGoogleAccessToken rejects when Google rejects the token', async () => {
  const fakeFetch = async () => ({ ok: false, async json() { return {}; } });

  await assert.rejects(
    () => verifyGoogleAccessToken('bad', { fetch: fakeFetch }),
    (err) => err.statusCode === 401
  );
});

test('verifyGoogleAccessToken rejects unverified email', async () => {
  const fakeFetch = async () => ({
    ok: true,
    async json() {
      return { email: 'token@gmail.com', email_verified: false };
    },
  });

  await assert.rejects(
    () => verifyGoogleAccessToken('token', { fetch: fakeFetch }),
    (err) => err.statusCode === 401
  );
});

test('resolveGoogleIdentity prefers a verified credential over accessToken', async () => {
  const fakeClient = {
    async verifyIdToken() {
      return { getPayload: () => ({ email: 'cred@gmail.com', email_verified: true }) };
    },
  };
  const fakeFetch = async () => {
    throw new Error('accessToken must not be used when credential is present');
  };

  const profile = await resolveGoogleIdentity(
    { credential: 'valid', accessToken: 'valid' },
    { clientId: 'client', client: fakeClient, fetch: fakeFetch }
  );

  assert.equal(profile.email, 'cred@gmail.com');
});

test('resolveGoogleIdentity falls back to a verified accessToken', async () => {
  const fakeFetch = async () => ({
    ok: true,
    async json() {
      return { email: 'token@gmail.com', email_verified: true };
    },
  });

  const profile = await resolveGoogleIdentity({ accessToken: 'valid' }, { fetch: fakeFetch });

  assert.equal(profile.email, 'token@gmail.com');
});

test('resolveGoogleIdentity rejects when neither credential nor accessToken is provided', async () => {
  await assert.rejects(() => resolveGoogleIdentity({}), (err) => err.statusCode === 400);
});
