// Locks this browser's copy of the app with the device's fingerprint, face or PIN (WebAuthn).
// No server checks the result, so it deters someone holding the phone. It does not encrypt
// the saved data or stop other people from opening the web address on their own device.

const random = (n) => crypto.getRandomValues(new Uint8Array(n));

export const canLock = async () =>
  !!window.PublicKeyCredential && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();

// Returns the credential ID to store. Throws if the user cancels.
export async function createLock(name) {
  const cred = await navigator.credentials.create({
    publicKey: {
      rp: { name },
      user: { id: random(16), name, displayName: name },
      challenge: random(32),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
    },
  });
  return btoa(String.fromCharCode(...new Uint8Array(cred.rawId)));
}

// Resolves only after the device has verified its user. Throws otherwise.
export async function checkLock(id) {
  await navigator.credentials.get({
    publicKey: {
      challenge: random(32),
      allowCredentials: [{ type: 'public-key', id: Uint8Array.from(atob(id), (c) => c.charCodeAt(0)), transports: ['internal'] }],
      userVerification: 'required',
    },
  });
}
