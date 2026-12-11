const test = require('node:test');
const assert = require('node:assert/strict');

const { verifyGoogleIdToken } = require('../src/utils/googleAuth');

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
