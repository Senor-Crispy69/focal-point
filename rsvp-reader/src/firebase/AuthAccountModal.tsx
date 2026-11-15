import React, { useState, useEffect } from 'react';
import type { User } from 'firebase/auth';
import {
  LogIn,
  LogOut,
  Cloud,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  X,
  ShieldCheck,
  User as UserIcon,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import {
  signInWithGoogle,
  signInWithGoogleRedirect,
  signOutUser,
  getFriendlyAuthErrorMessage,
} from './firebaseConfig';
import type { CloudSyncStatus } from './cloudSyncService';

interface AuthAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  syncStatus: CloudSyncStatus;
  onTriggerSync: () => Promise<void>;
  initialError?: string | null;
}

export const AuthAccountModal: React.FC<AuthAccountModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  syncStatus,
  onTriggerSync,
  initialError,
}) => {
  const [authError, setAuthError] = useState<string | null>(initialError || null);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [isSyncingManual, setIsSyncingManual] = useState(false);

  useEffect(() => {
    if (initialError) {
      setAuthError(initialError);
    }
  }, [initialError, isOpen]);

  if (!isOpen) return null;

  const handleSignIn = async () => {
    setAuthError(null);
    setIsAuthenticating(true);
    try {
      const user = await signInWithGoogle();
      if (user) {
        await onTriggerSync();
        onClose();
      }
    } catch (err: any) {
      console.error('[Auth] Google sign in error:', err);
      setAuthError(getFriendlyAuthErrorMessage(err));
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleRedirectSignIn = async () => {
    setAuthError(null);
    setIsRedirecting(true);
    try {
      await signInWithGoogleRedirect();
    } catch (err: any) {
      console.error('[Auth] Google redirect sign in error:', err);
      setAuthError(getFriendlyAuthErrorMessage(err));
      setIsRedirecting(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    try {
      await signOutUser();
      onClose();
    } catch (err: any) {
      console.error('[Auth] Sign out error:', err);
      setAuthError(getFriendlyAuthErrorMessage(err));
    }
  };

  const handleManualSync = async () => {
    setIsSyncingManual(true);
    try {
      await onTriggerSync();
    } catch (err: any) {
      console.error('[Sync] Manual sync failed:', err);
    } finally {
      setIsSyncingManual(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-stone-900/95 border border-stone-800 rounded-3xl p-6 sm:p-7 shadow-2xl relative text-stone-100 backdrop-blur-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Glow ambient background accent */}
        <div className="absolute -top-24 -right-24 w-52 h-52 bg-red-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-52 h-52 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-full text-stone-400 hover:text-stone-100 hover:bg-stone-800/80 transition-colors"
          aria-label="Close Account Modal"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-red-500/20 to-red-600/30 border border-red-500/30 flex items-center justify-center text-red-400">
            {currentUser ? (
              <UserIcon className="w-5 h-5" />
            ) : (
              <ShieldCheck className="w-5 h-5" />
            )}
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-white">
              {currentUser ? 'Your Cloud Account' : 'Sign in to FocalPoint'}
            </h2>
            <p className="text-xs text-stone-400">
              {currentUser
                ? 'Synced to your private Cloud Firestore vault'
                : 'Google Sign-In Only • Private & Encrypted'}
            </p>
          </div>
        </div>

        {authError && (
          <div className="mb-4 p-3.5 rounded-2xl bg-red-950/60 border border-red-800/80 text-red-200 text-xs flex items-start gap-2.5 leading-relaxed">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
            <span>{authError}</span>
          </div>
        )}

        {currentUser ? (
          /* Signed In View */
          <div className="space-y-5">
            {/* User Profile Card */}
            <div className="flex items-center gap-4 p-4 rounded-2xl bg-stone-950/60 border border-stone-800/90">
              {currentUser.photoURL ? (
                <img
                  src={currentUser.photoURL}
                  alt={currentUser.displayName || 'User'}
                  className="w-14 h-14 rounded-full border-2 border-stone-700 object-cover shrink-0"
                />
              ) : (
                <div className="w-14 h-14 rounded-full bg-stone-800 border-2 border-stone-700 flex items-center justify-center text-stone-300 font-semibold text-lg shrink-0">
                  {(currentUser.displayName || currentUser.email || 'U')[0].toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <h3 className="font-semibold text-stone-100 truncate text-base">
                    {currentUser.displayName || 'FocalPoint Reader'}
                  </h3>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    Active
                  </span>
                </div>
                <p className="text-xs text-stone-400 truncate mt-0.5">
                  {currentUser.email}
                </p>
                <p className="text-[10px] text-stone-500 mt-1 font-mono">
                  ID: {currentUser.uid.slice(0, 12)}...
                </p>
              </div>
            </div>

            {/* Sync Telemetry */}
            <div className="p-4 rounded-2xl bg-stone-950/40 border border-stone-800/70 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-stone-400 flex items-center gap-1.5">
                  <Cloud className="w-4 h-4 text-blue-400" />
                  Cloud Firestore Status
                </span>
                {syncStatus.isSyncing || isSyncingManual ? (
                  <span className="flex items-center gap-1.5 text-amber-400 font-medium">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    Syncing...
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Up to date
                  </span>
                )}
              </div>

              <div className="text-[11px] text-stone-400 flex justify-between items-center pt-1 border-t border-stone-800/60">
                <span>Last Cloud Sync:</span>
                <span className="font-mono text-stone-300">
                  {syncStatus.lastSyncedAt
                    ? new Date(syncStatus.lastSyncedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })
                    : 'Just now'}
                </span>
              </div>

              <div className="text-[11px] text-stone-400 flex justify-between items-center">
                <span>Synced Documents:</span>
                <span className="font-mono text-stone-300">
                  {syncStatus.docsSynced} documents saved in cloud
                </span>
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleManualSync}
                disabled={isSyncingManual || syncStatus.isSyncing}
                className="flex-1 py-3 px-4 rounded-2xl bg-stone-800 hover:bg-stone-700/80 active:scale-[0.98] text-xs font-semibold text-stone-200 border border-stone-700/80 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    isSyncingManual || syncStatus.isSyncing ? 'animate-spin' : ''
                  }`}
                />
                Sync Now
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="py-3 px-4 rounded-2xl bg-red-950/40 hover:bg-red-900/50 active:scale-[0.98] text-xs font-semibold text-red-300 border border-red-900/60 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        ) : (
          /* Signed Out View */
          <div className="space-y-5">
            <div className="p-4 rounded-2xl bg-stone-950/60 border border-stone-800/80 text-xs text-stone-300 space-y-2.5 leading-relaxed">
              <div className="flex items-center gap-2 font-semibold text-stone-200">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span>Seamless Reading Across All Devices</span>
              </div>
              <p>
                Sign in with your Google account to automatically store your books,
                EPUBs, PDFs, reading progress, and retention analytics in your own
                Cloud Firestore database.
              </p>
              <ul className="list-disc list-inside space-y-1 text-stone-400 text-[11px]">
                <li>Strict owner-only Firestore isolation</li>
                <li>Zero password hassle — 1-click Google sign in</li>
                <li>Pick up reading on phone, iPad, or desktop instantly</li>
              </ul>
            </div>

            {/* Primary Google Sign-In Button (Popup) */}
            <button
              type="button"
              onClick={handleSignIn}
              disabled={isAuthenticating || isRedirecting}
              className="w-full py-3.5 px-5 rounded-2xl bg-white hover:bg-stone-100 active:scale-[0.98] text-stone-900 font-semibold text-sm shadow-lg transition-all flex items-center justify-center gap-3 disabled:opacity-60 cursor-pointer"
            >
              {isAuthenticating ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin text-stone-900" />
                  <span>Connecting with Google...</span>
                </>
              ) : (
                <>
                  {/* Google 'G' SVG Logo */}
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                </>
              )}
            </button>

            {/* Mobile / Fallback Redirect Mode Button */}
            <button
              type="button"
              onClick={handleRedirectSignIn}
              disabled={isAuthenticating || isRedirecting}
              className="w-full py-2.5 px-4 rounded-xl bg-stone-800/80 hover:bg-stone-700/80 active:scale-[0.98] text-stone-300 hover:text-white font-medium text-xs border border-stone-700/60 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {isRedirecting ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Redirecting to Google...</span>
                </>
              ) : (
                <>
                  <ExternalLink className="w-3.5 h-3.5 opacity-70" />
                  <span>Use Redirect Sign-In (Recommended for Mobile/Safari)</span>
                </>
              )}
            </button>

            <p className="text-center text-[11px] text-stone-500">
              Only Google Authentication is enabled. No password required.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
