import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: "AIzaSyB6BUos5csNtZXEdNUKW223rPXAWaIHNEo",
  authDomain: "focalpoint-rsvp.firebaseapp.com",
  projectId: "focalpoint-rsvp",
  storageBucket: "focalpoint-rsvp.firebasestorage.app",
  messagingSenderId: "168867350277",
  appId: "1:168867350277:web:7289608a172c1b9e48196c",
};

// Initialize Firebase App singleton
export const firebaseApp =
  getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Initialize Firebase Auth
export const auth = getAuth(firebaseApp);

// Initialize Cloud Firestore
export const db = getFirestore(firebaseApp);

// Configure Google Auth Provider with custom parameters
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({
  prompt: 'select_account',
});

/**
 * Sign in with Google using popup, with automatic redirect fallback if popup is blocked
 */
export async function signInWithGoogle(): Promise<User | null> {
  try {
    const result = await signInWithPopup(auth, googleAuthProvider);
    return result.user;
  } catch (err: any) {
    console.warn('[Auth] signInWithPopup encountered error/block:', err?.code, err?.message);
    // If popup was blocked or closed immediately by an aggressive browser policy (iOS Safari / mobile)
    if (
      err?.code === 'auth/popup-blocked' ||
      err?.code === 'auth/cancelled-popup-request'
    ) {
      await signInWithRedirect(auth, googleAuthProvider);
      return null;
    }
    throw err;
  }
}

/**
 * Explicit redirect sign in for mobile or environments where popups are restricted
 */
export async function signInWithGoogleRedirect(): Promise<void> {
  await signInWithRedirect(auth, googleAuthProvider);
}

/**
 * Checks for a pending redirect credential when the page loads
 */
export async function checkRedirectResult(): Promise<User | null> {
  try {
    const result = await getRedirectResult(auth);
    return result?.user ?? null;
  } catch (err: any) {
    console.warn('[Auth] Redirect result processing:', err?.code, err?.message);
    return null;
  }
}

/**
 * Sign out current authenticated user
 */
export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

/**
 * Subscribe to auth state changes
 */
export function subscribeToAuthState(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, callback);
}

/**
 * Converts Firebase auth error codes into helpful user guidance
 */
export function getFriendlyAuthErrorMessage(err: any): string {
  if (!err) return 'An unknown authentication error occurred.';
  const code = err.code || '';
  const message = err.message || '';

  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Google sign-in is enabled on focalpoint-rsvp. If this was just deployed, please refresh your browser.';
    case 'auth/unauthorized-domain':
      return 'This web domain is not yet authorized in Firebase OAuth. Please open the official live app at https://focalpoint-rsvp.web.app.';
    case 'auth/popup-blocked':
      return 'Browser pop-up was blocked. Tap "Continue with Redirect Mode" below.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing. Tap "Continue with Google" to try again.';
    case 'auth/cancelled-popup-request':
      return 'A sign-in request is already in progress. Please check your open tabs or windows.';
    case 'auth/network-request-failed':
      return 'Network connection error contacting Firebase servers. Check your internet connection and try again.';
    default:
      return message || 'Failed to sign in with Google. Please try again.';
  }
}
