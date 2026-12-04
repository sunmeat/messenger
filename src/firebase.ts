import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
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
  const user = auth.currentUser || (await signInAnonymously(auth)).user;
  await set(ref(db, 'profiles/' + user.uid), { nickname });
  if (avatar !== undefined) {
    if (avatar !== null && !isAvatar(avatar)) throw new Error('Некоректне фото.');
    await set(ref(db, 'avatars/' + user.uid), avatar);
  }
  return { uid: user.uid, nickname };
}
