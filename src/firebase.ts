import { FirebaseError, initializeApp } from 'firebase/app';
import { getAdditionalUserInfo, getAuth, GithubAuthProvider, GoogleAuthProvider, linkWithPopup, signInAnonymously, signInWithCredential, signInWithPopup, signOut } from 'firebase/auth';
import type { UserCredential } from 'firebase/auth';
import { get, getDatabase, ref, set } from 'firebase/database';
import { isAvatar } from './avatar';

const env = import.meta.env;
export const configured = Boolean(env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_API_KEY !== 'YOUR_FIREBASE_WEB_API_KEY');
const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY || 'missing-configuration',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'a61-telegram.firebaseapp.com',
  databaseURL: env.VITE_FIREBASE_DATABASE_URL || 'https://a61-telegram-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'a61-telegram',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'a61-telegram.firebasestorage.app',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '855533904264',
  appId: env.VITE_FIREBASE_APP_ID || '1:855533904264:web:9dc65a861ed5b186165a3d'
});
export const auth = getAuth(app);
export const db = getDatabase(app);

export async function loadMyAvatar(): Promise<string | null> {
  if (!configured) return null;
  await auth.authStateReady();
  if (!auth.currentUser) return null;
  const value: unknown = (await get(ref(db, 'avatars/' + auth.currentUser.uid))).val();
  return isAvatar(value) ? value : null;
}

// undefined means retain the stored avatar; null explicitly removes it.
export async function join(nickname: string, avatar?: string | null) {
  await auth.authStateReady();
  // Explicit guest entry must not silently reuse another person's Google identity.
  if (auth.currentUser && !auth.currentUser.isAnonymous) await signOut(auth);
  const user = auth.currentUser || (await signInAnonymously(auth)).user;
  await set(ref(db, 'profiles/' + user.uid), { nickname });
  if (avatar !== undefined) {
    if (avatar !== null && !isAvatar(avatar)) throw new Error('Некоректне фото.');
    await set(ref(db, 'avatars/' + user.uid), avatar);
  }
  return { uid: user.uid, nickname };
}

export type SocialProvider = 'google' | 'github';

export async function joinSocial(method: SocialProvider, preferredNickname?: string, avatar?: string | null) {
  await auth.authStateReady();
  const provider = method === 'google' ? new GoogleAuthProvider() : new GithubAuthProvider();
  if (method === 'google') {
    provider.setCustomParameters({ prompt: 'select_account' });
    provider.addScope('email');
    provider.addScope('profile');
  } else {
    // Request email only; no repository or organization permissions.
    provider.addScope('user:email');
  }

  let result: UserCredential;
  if (auth.currentUser?.isAnonymous) {
    // Upgrade an existing guest where possible, preserving their UID and messages.
    try {
      result = await linkWithPopup(auth.currentUser, provider);
    } catch (error) {
      if (!(error instanceof FirebaseError) || error.code !== 'auth/credential-already-in-use') throw error;
      const credential = method === 'google' ? GoogleAuthProvider.credentialFromError(error) : GithubAuthProvider.credentialFromError(error);
      if (!credential) throw error;
      // The selected Google identity already has its own UID.
      result = await signInWithCredential(auth, credential);
    }
  } else {
    result = await signInWithPopup(auth, provider);
  }
  const user = result.user;
  // Use the same verified email claim as the database rules.
  const { claims } = await user.getIdTokenResult(true);
  const email = claims.email_verified === true && typeof claims.email === 'string' ? claims.email : null;
  if (method === 'google' && !email) {
    throw new Error('Google не надав підтверджену електронну пошту.');
  }
  const username = getAdditionalUserInfo(result)?.username;
  const profileRef = ref(db, 'profiles/' + user.uid);
  const existing = (await get(profileRef)).val();
  const validName = (value: unknown): string | undefined => {
    if (typeof value !== 'string') return undefined;
    const name = value.trim().slice(0, 32);
    return name.length >= 2 ? name : undefined;
  };
  const nickname = validName(preferredNickname) || validName(existing?.nickname) ||
    validName(user.displayName) || validName(username) || (method === 'google' ? 'Учасник Google' : 'Учасник GitHub');
  // Email is private profile data; never include it in messages or public avatar records.
  await set(profileRef, email ? { nickname, email } : { nickname });
  const avatarRef = ref(db, 'avatars/' + user.uid);
  if (avatar !== undefined) {
    if (avatar !== null && !isAvatar(avatar)) throw new Error('Некоректне фото.');
    await set(avatarRef, avatar);
  }
  // Existing avatar should not prevent Google sign-in if avatar rules are not yet deployed.
  const savedAvatar: unknown = avatar === undefined
    ? await get(avatarRef).then(snapshot => snapshot.val()).catch(() => null)
    : avatar;
  return { uid: user.uid, nickname, avatar: isAvatar(savedAvatar) ? savedAvatar : null };
}
