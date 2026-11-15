import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from './firebaseConfig';
import type {
  Bookmark,
  IngestedDocument,
  ReadingProgress,
  ReadingSessionLog,
  RetentionQuizResult,
  RSVPSettings,
} from '../types/rsvp';
import {
  getAllDocumentsFromDb,
  saveDocumentToDb,
  deleteDocumentFromDb,
} from '../storage/indexedDbStore';
import {
  loadBookmarks,
  loadProgressMap,
  loadQuizResults,
  loadSessionLogs,
  loadSettings,
  saveAllBookmarksInternal,
  saveProgressMap,
  saveQuizResult,
  saveSessionLog,
  saveSettings,
  getLastActiveDocumentId,
  setLastActiveDocumentId,
} from '../storage/localPersistence';

const CHUNK_SIZE_CHARS = 400_000; // ~400KB safe chunk limit
export const MAX_USER_CLOUD_STORAGE_BYTES = 50 * 1024 * 1024; // 50MB (52,428,800 bytes)

export interface CloudStorageUsage {
  usedBytes: number;
  maxBytes: number;
  percentage: number;
  docCount: number;
  formattedUsed: string;
  formattedMax: string;
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface CloudSyncStatus {
  isSyncing: boolean;
  lastSyncedAt: number | null;
  error: string | null;
  docsSynced: number;
}

/**
 * Calculates a user's current Cloud Firestore storage usage across all stored documents
 */
export async function getUserCloudStorageUsage(user: User): Promise<CloudStorageUsage> {
  if (!user || !user.uid) {
    return {
      usedBytes: 0,
      maxBytes: MAX_USER_CLOUD_STORAGE_BYTES,
      percentage: 0,
      docCount: 0,
      formattedUsed: '0 MB',
      formattedMax: '50.0 MB',
    };
  }

  try {
    const docsColRef = collection(db, 'users', user.uid, 'documents');
    const snap = await getDocs(docsColRef);
    let totalBytes = 0;
    snap.docs.forEach((d) => {
      const data = d.data();
      if (typeof data.storageBytes === 'number' && data.storageBytes >= 0) {
        totalBytes += data.storageBytes;
      } else if (typeof data.rawText === 'string') {
        totalBytes += typeof TextEncoder !== 'undefined'
          ? new TextEncoder().encode(data.rawText).length
          : data.rawText.length;
      }
    });

    const percentage = Math.min(100, (totalBytes / MAX_USER_CLOUD_STORAGE_BYTES) * 100);
    return {
      usedBytes: totalBytes,
      maxBytes: MAX_USER_CLOUD_STORAGE_BYTES,
      percentage: Math.round(percentage * 10) / 10,
      docCount: snap.docs.length,
      formattedUsed: formatBytes(totalBytes),
      formattedMax: formatBytes(MAX_USER_CLOUD_STORAGE_BYTES),
    };
  } catch (err) {
    console.warn('[CloudSync] Error computing cloud storage usage:', err);
    return {
      usedBytes: 0,
      maxBytes: MAX_USER_CLOUD_STORAGE_BYTES,
      percentage: 0,
      docCount: 0,
      formattedUsed: '0 MB',
      formattedMax: '50.0 MB',
    };
  }
}

/**
 * Persist user profile metadata, settings, and progressMap to Cloud Firestore
 */
export async function syncUserProfileAndSettingsToCloud(
  user: User,
  extra?: {
    settings?: RSVPSettings;
    progressMap?: Record<string, ReadingProgress>;
    lastActiveDocId?: string | null;
  }
): Promise<void> {
  if (!user || !user.uid) return;
  const userRef = doc(db, 'users', user.uid);

  const payload: Record<string, any> = {
    uid: user.uid,
    email: user.email || null,
    displayName: user.displayName || null,
    photoURL: user.photoURL || null,
    updatedAt: Date.now(),
  };

  if (extra?.settings) {
    payload.settings = extra.settings;
  }
  if (extra?.progressMap) {
    payload.progressMap = extra.progressMap;
  }
  if (extra?.lastActiveDocId !== undefined) {
    payload.lastActiveDocumentId = extra.lastActiveDocId;
  }

  await setDoc(userRef, payload, { merge: true });
}

/**
 * Save an IngestedDocument to Cloud Firestore with 50MB quota enforcement,
 * chunking rawText if larger than 400KB
 */
export async function saveDocumentToCloud(
  user: User,
  document: IngestedDocument
): Promise<{ success: boolean; storageUsage?: CloudStorageUsage; error?: string }> {
  if (!user || !user.uid || !document.id) {
    return { success: false, error: 'User is not authenticated' };
  }

  const docBytes =
    document.storageBytes ??
    (typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(document.rawText).length
      : document.rawText.length);

  // Check 50MB per-user storage quota
  const currentUsage = await getUserCloudStorageUsage(user);
  const docRef = doc(db, 'users', user.uid, 'documents', document.id);
  const existingSnap = await getDoc(docRef);
  const existingDocBytes = existingSnap.exists()
    ? (existingSnap.data().storageBytes ||
       (typeof TextEncoder !== 'undefined'
         ? new TextEncoder().encode(existingSnap.data().rawText || '').length
         : (existingSnap.data().rawText || '').length))
    : 0;

  const netDeltaBytes = docBytes - existingDocBytes;
  if (currentUsage.usedBytes + netDeltaBytes > MAX_USER_CLOUD_STORAGE_BYTES) {
    const errorMsg = `Cannot save to cloud: 50MB storage quota reached. You have used ${currentUsage.formattedUsed} of your 50.0 MB limit. Please delete some cloud documents first.`;
    throw new Error(errorMsg);
  }

  const isOversized = document.rawText.length > CHUNK_SIZE_CHARS;

  if (!isOversized) {
    await setDoc(docRef, {
      id: document.id,
      title: document.title.slice(0, 500),
      sourceType: document.sourceType,
      rawText: document.rawText,
      wordCount: document.wordCount,
      createdAt: document.createdAt,
      lastReadTimestamp: document.lastReadTimestamp ?? null,
      chapterMap: document.chapterMap ?? [],
      updatedAt: Date.now(),
      isChunked: false,
      chunkCount: 0,
      storageBytes: docBytes,
      storedInCloud: true,
    });
  } else {
    // Large document: chunk text across subcollection
    const chunks: string[] = [];
    for (let i = 0; i < document.rawText.length; i += CHUNK_SIZE_CHARS) {
      chunks.push(document.rawText.slice(i, i + CHUNK_SIZE_CHARS));
    }

    // Write base document record
    await setDoc(docRef, {
      id: document.id,
      title: document.title.slice(0, 500),
      sourceType: document.sourceType,
      rawText: '',
      wordCount: document.wordCount,
      createdAt: document.createdAt,
      lastReadTimestamp: document.lastReadTimestamp ?? null,
      chapterMap: document.chapterMap ?? [],
      updatedAt: Date.now(),
      isChunked: true,
      chunkCount: chunks.length,
      storageBytes: docBytes,
      storedInCloud: true,
    });

    // Write chunks
    const batch = writeBatch(db);
    for (let i = 0; i < chunks.length; i++) {
      const chunkRef = doc(
        db,
        'users',
        user.uid,
        'documents',
        document.id,
        'chunks',
        `chunk_${i}`
      );
      batch.set(chunkRef, {
        index: i,
        text: chunks[i],
        updatedAt: Date.now(),
      });
    }
    await batch.commit();
  }

  // Update user profile record with cloudStorageBytesUsed
  const updatedUsageBytes = Math.max(0, currentUsage.usedBytes + netDeltaBytes);
  const userRef = doc(db, 'users', user.uid);
  await setDoc(userRef, { cloudStorageBytesUsed: updatedUsageBytes }, { merge: true });

  // Update local IndexedDB with storedInCloud: true and storageBytes
  await saveDocumentToDb({
    ...document,
    storedInCloud: true,
    storageBytes: docBytes,
  });

  return {
    success: true,
    storageUsage: {
      ...currentUsage,
      usedBytes: updatedUsageBytes,
      formattedUsed: formatBytes(updatedUsageBytes),
      percentage: Math.round((updatedUsageBytes / MAX_USER_CLOUD_STORAGE_BYTES) * 1000) / 10,
    },
  };
}

/**
 * Delete a document from Cloud Firestore and update user storage usage
 */
export async function deleteDocumentFromCloud(
  user: User,
  docId: string
): Promise<void> {
  if (!user || !user.uid || !docId) return;
  const docRef = doc(db, 'users', user.uid, 'documents', docId);

  // Check if chunked and remove chunks if any
  try {
    const chunksSnap = await getDocs(
      collection(db, 'users', user.uid, 'documents', docId, 'chunks')
    );
    if (!chunksSnap.empty) {
      const batch = writeBatch(db);
      chunksSnap.forEach((c) => batch.delete(c.ref));
      await batch.commit();
    }
  } catch (err) {
    console.warn('[CloudSync] Warning cleaning chunks for', docId, err);
  }

  await deleteDoc(docRef);

  // Recalculate usage and update user profile
  const usage = await getUserCloudStorageUsage(user);
  const userRef = doc(db, 'users', user.uid);
  await setDoc(userRef, { cloudStorageBytesUsed: usage.usedBytes }, { merge: true });

  // Mark local document as not stored in cloud (preserves local copy)
  const localDocs = await getAllDocumentsFromDb();
  const target = localDocs.find((d) => d.id === docId);
  if (target) {
    await saveDocumentToDb({ ...target, storedInCloud: false });
  }
}

/**
 * Save a Bookmark to Cloud Firestore
 */
export async function saveBookmarkToCloud(
  user: User,
  bookmark: Bookmark
): Promise<void> {
  if (!user || !user.uid || !bookmark.id) return;
  const bookmarkRef = doc(db, 'users', user.uid, 'bookmarks', bookmark.id);
  await setDoc(bookmarkRef, {
    id: bookmark.id,
    documentId: bookmark.documentId,
    wordIndex: bookmark.wordIndex,
    contextSnippet: (bookmark.contextSnippet || '').slice(0, 2000),
    note: bookmark.note ? bookmark.note.slice(0, 5000) : null,
    createdAt: bookmark.createdAt,
  });
}

/**
 * Delete a Bookmark from Cloud Firestore
 */
export async function deleteBookmarkFromCloud(
  user: User,
  bookmarkId: string
): Promise<void> {
  if (!user || !user.uid || !bookmarkId) return;
  const bookmarkRef = doc(db, 'users', user.uid, 'bookmarks', bookmarkId);
  await deleteDoc(bookmarkRef);
}

/**
 * Save a ReadingSessionLog to Cloud Firestore
 */
export async function saveSessionLogToCloud(
  user: User,
  session: ReadingSessionLog
): Promise<void> {
  if (!user || !user.uid || !session.sessionId) return;
  const sessionRef = doc(db, 'users', user.uid, 'sessions', session.sessionId);
  await setDoc(sessionRef, {
    sessionId: session.sessionId,
    documentId: session.documentId,
    documentTitle: session.documentTitle || null,
    startTime: session.startTime,
    endTime: session.endTime,
    activeDurationMs: session.activeDurationMs,
    wordsRead: session.wordsRead,
    forwardWords: session.forwardWords,
    rewoundWords: session.rewoundWords,
    averageTargetWPM: session.averageTargetWPM,
    effectiveWPM: session.effectiveWPM,
    peakWPM: session.peakWPM,
    comprehensionStabilityScore: session.comprehensionStabilityScore,
    retentionScorePercentage:
      typeof session.retentionScorePercentage === 'number'
        ? session.retentionScorePercentage
        : null,
    quizId: session.quizId || null,
  });
}

/**
 * Save a RetentionQuizResult to Cloud Firestore
 */
export async function saveQuizResultToCloud(
  user: User,
  quizResult: RetentionQuizResult
): Promise<void> {
  if (!user || !user.uid || !quizResult.quizId) return;
  const quizRef = doc(db, 'users', user.uid, 'quizResults', quizResult.quizId);
  await setDoc(quizRef, {
    quizId: quizResult.quizId,
    documentId: quizResult.documentId,
    documentTitle: quizResult.documentTitle,
    sessionId: quizResult.sessionId || null,
    timestamp: quizResult.timestamp,
    readingWPM: quizResult.readingWPM,
    effectiveWPM: quizResult.effectiveWPM,
    totalQuestions: quizResult.totalQuestions,
    correctAnswers: quizResult.correctAnswers,
    scorePercentage: quizResult.scorePercentage,
    durationMs: quizResult.durationMs,
    keyTakeaway: quizResult.keyTakeaway || null,
    answers: quizResult.answers ?? [],
  });
}

/**
 * Initial or periodic full sync when user logs in:
 * Pulls all documents, settings, progress, bookmarks, sessions, and quizzes from Cloud Firestore
 * and synchronizes with local storage.
 * If local items exist that are not on cloud, pushes them up to cloud.
 */
export async function syncUserData(user: User): Promise<{
  documentsCount: number;
  bookmarksCount: number;
  sessionsCount: number;
  quizCount: number;
}> {
  if (!user || !user.uid) {
    throw new Error('User is not authenticated.');
  }

  const userDocRef = doc(db, 'users', user.uid);
  const userDocSnap = await getDoc(userDocRef);

  // 1. Synchronize Settings & Progress
  const localSettings = loadSettings();
  const localProgressMap = loadProgressMap();
  const localLastActiveDocId = getLastActiveDocumentId();

  if (userDocSnap.exists()) {
    const cloudUserData = userDocSnap.data();
    if (cloudUserData.settings) {
      saveSettings(cloudUserData.settings);
    } else {
      await setDoc(userDocRef, { settings: localSettings }, { merge: true });
    }

    if (cloudUserData.progressMap) {
      const mergedProgress = {
        ...cloudUserData.progressMap,
        ...localProgressMap,
      };
      saveProgressMap(mergedProgress);
      await setDoc(userDocRef, { progressMap: mergedProgress }, { merge: true });
    } else if (Object.keys(localProgressMap).length > 0) {
      await setDoc(userDocRef, { progressMap: localProgressMap }, { merge: true });
    }

    if (cloudUserData.lastActiveDocumentId) {
      setLastActiveDocumentId(cloudUserData.lastActiveDocumentId);
    } else if (localLastActiveDocId) {
      await setDoc(
        userDocRef,
        { lastActiveDocumentId: localLastActiveDocId },
        { merge: true }
      );
    }
  } else {
    // Create new user profile document
    await syncUserProfileAndSettingsToCloud(user, {
      settings: localSettings,
      progressMap: localProgressMap,
      lastActiveDocId: localLastActiveDocId,
    });
  }

  // 2. Synchronize Documents
  const localDocs = await getAllDocumentsFromDb();
  const localDocMap = new Map(localDocs.map((d) => [d.id, d]));

  const docsColRef = collection(db, 'users', user.uid, 'documents');
  const cloudDocsSnap = await getDocs(docsColRef);

  for (const cloudDoc of cloudDocsSnap.docs) {
    const data = cloudDoc.data();
    let rawText = data.rawText || '';

    if (data.isChunked && data.chunkCount > 0) {
      const chunksSnap = await getDocs(
        query(
          collection(db, 'users', user.uid, 'documents', cloudDoc.id, 'chunks'),
          orderBy('index', 'asc')
        )
      );
      rawText = chunksSnap.docs.map((c) => c.data().text || '').join('');
    }

    const docBytes =
      data.storageBytes ||
      (typeof TextEncoder !== 'undefined'
        ? new TextEncoder().encode(rawText).length
        : rawText.length);

    const docModel: IngestedDocument = {
      id: data.id || cloudDoc.id,
      title: data.title || 'Untitled',
      sourceType: data.sourceType || 'md',
      rawText,
      wordCount: data.wordCount || 0,
      createdAt: data.createdAt || Date.now(),
      lastReadTimestamp: data.lastReadTimestamp ?? undefined,
      chapterMap: data.chapterMap || [],
      storageBytes: docBytes,
      storedInCloud: true,
    };

    await saveDocumentToDb(docModel);
    localDocMap.delete(docModel.id);
  }

  // Push local documents marked for cloud that were not yet in the cloud
  for (const [, localDoc] of localDocMap) {
    if (localDoc.sourceType !== 'sample' && localDoc.storedInCloud) {
      try {
        await saveDocumentToCloud(user, localDoc);
      } catch (quotaErr) {
        console.warn('[CloudSync] Storage quota reached while pushing local doc:', quotaErr);
      }
    }
  }

  // 3. Synchronize Bookmarks
  const localBookmarks = loadBookmarks();
  const localBookmarkMap = new Map(localBookmarks.map((b) => [b.id, b]));

  const bookmarksColRef = collection(db, 'users', user.uid, 'bookmarks');
  const cloudBookmarksSnap = await getDocs(bookmarksColRef);
  const cloudBookmarks: Bookmark[] = [];

  for (const bDoc of cloudBookmarksSnap.docs) {
    const b = bDoc.data() as Bookmark;
    cloudBookmarks.push(b);
    localBookmarkMap.delete(b.id);
  }

  // Push any offline local bookmarks to cloud
  for (const [, localB] of localBookmarkMap) {
    cloudBookmarks.push(localB);
    await saveBookmarkToCloud(user, localB);
  }
  saveAllBookmarksInternal(cloudBookmarks);

  // 4. Synchronize Sessions
  const localSessions = loadSessionLogs();
  const localSessionMap = new Map(localSessions.map((s) => [s.sessionId, s]));

  const sessionsColRef = collection(db, 'users', user.uid, 'sessions');
  const cloudSessionsSnap = await getDocs(sessionsColRef);
  for (const sDoc of cloudSessionsSnap.docs) {
    const s = sDoc.data() as ReadingSessionLog;
    saveSessionLog(s);
    localSessionMap.delete(s.sessionId);
  }
  for (const [, localS] of localSessionMap) {
    await saveSessionLogToCloud(user, localS);
  }

  // 5. Synchronize Quiz Results
  const localQuizzes = loadQuizResults();
  const localQuizMap = new Map(localQuizzes.map((q) => [q.quizId, q]));

  const quizColRef = collection(db, 'users', user.uid, 'quizResults');
  const cloudQuizSnap = await getDocs(quizColRef);
  for (const qDoc of cloudQuizSnap.docs) {
    const q = qDoc.data() as RetentionQuizResult;
    saveQuizResult(q);
    localQuizMap.delete(q.quizId);
  }
  for (const [, localQ] of localQuizMap) {
    await saveQuizResultToCloud(user, localQ);
  }

  const allUpdatedDocs = await getAllDocumentsFromDb();

  return {
    documentsCount: allUpdatedDocs.length,
    bookmarksCount: cloudBookmarks.length,
    sessionsCount: loadSessionLogs().length,
    quizCount: loadQuizResults().length,
  };
}

