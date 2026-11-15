import type { IngestedDocument, TokenizedPayload } from '../types/rsvp';

export const DB_NAME = 'rsvp_reader_db';
export const DB_VERSION = 1;
export const DOCUMENTS_STORE = 'documents';
export const TOKENIZED_PAYLOADS_STORE = 'tokenized_payloads';

// In-memory fallback stores for environments without IndexedDB (e.g., Node/jsdom tests)
const memoryDocuments = new Map<string, IngestedDocument>();
const memoryTokenizedPayloads = new Map<string, TokenizedPayload>();

let dbPromise: Promise<IDBDatabase | null> | null = null;

function isIndexedDbAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null && typeof indexedDB.open === 'function';
  } catch {
    return false;
  }
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (!isIndexedDbAvailable()) {
    return Promise.resolve(null);
  }
  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(DOCUMENTS_STORE)) {
          db.createObjectStore(DOCUMENTS_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(TOKENIZED_PAYLOADS_STORE)) {
          db.createObjectStore(TOKENIZED_PAYLOADS_STORE, { keyPath: 'documentId' });
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };

      request.onblocked = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function cloneDocument(doc: IngestedDocument): IngestedDocument {
  return {
    ...doc,
    chapterMap: Array.isArray(doc.chapterMap) ? doc.chapterMap.map((c) => ({ ...c })) : [],
  };
}

export async function saveDocumentToDb(
  doc: IngestedDocument,
  tokenized?: TokenizedPayload
): Promise<void> {
  const clonedDoc = cloneDocument(doc);
  memoryDocuments.set(clonedDoc.id, clonedDoc);
  if (tokenized) {
    memoryTokenizedPayloads.set(tokenized.documentId, tokenized);
  }

  const db = await openDatabase();
  if (!db) {
    return;
  }

  return new Promise<void>((resolve) => {
    try {
      const storeNames = tokenized
        ? [DOCUMENTS_STORE, TOKENIZED_PAYLOADS_STORE]
        : [DOCUMENTS_STORE];
      const tx = db.transaction(storeNames, 'readwrite');
      tx.objectStore(DOCUMENTS_STORE).put(clonedDoc);
      if (tokenized) {
        tx.objectStore(TOKENIZED_PAYLOADS_STORE).put(tokenized);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveTokenizedPayloadToDb(payload: TokenizedPayload): Promise<void> {
  memoryTokenizedPayloads.set(payload.documentId, payload);

  const db = await openDatabase();
  if (!db) {
    return;
  }

  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([TOKENIZED_PAYLOADS_STORE], 'readwrite');
      tx.objectStore(TOKENIZED_PAYLOADS_STORE).put(payload);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getDocumentFromDb(id: string): Promise<IngestedDocument | null> {
  const db = await openDatabase();
  if (!db) {
    const cached = memoryDocuments.get(id);
    return cached ? cloneDocument(cached) : null;
  }

  return new Promise<IngestedDocument | null>((resolve) => {
    try {
      const tx = db.transaction([DOCUMENTS_STORE], 'readonly');
      const request = tx.objectStore(DOCUMENTS_STORE).get(id);
      request.onsuccess = () => {
        const result = (request.result as IngestedDocument | undefined) ?? memoryDocuments.get(id) ?? null;
        if (result) {
          memoryDocuments.set(result.id, cloneDocument(result));
        }
        resolve(result ? cloneDocument(result) : null);
      };
      request.onerror = () => {
        const fallback = memoryDocuments.get(id);
        resolve(fallback ? cloneDocument(fallback) : null);
      };
    } catch {
      const fallback = memoryDocuments.get(id);
      resolve(fallback ? cloneDocument(fallback) : null);
    }
  });
}

export async function getAllDocumentsFromDb(): Promise<IngestedDocument[]> {
  const db = await openDatabase();
  if (!db) {
    return Array.from(memoryDocuments.values())
      .map(cloneDocument)
      .sort((a, b) => (b.lastReadTimestamp ?? b.createdAt) - (a.lastReadTimestamp ?? a.createdAt));
  }

  return new Promise<IngestedDocument[]>((resolve) => {
    try {
      const tx = db.transaction([DOCUMENTS_STORE], 'readonly');
      const request = tx.objectStore(DOCUMENTS_STORE).getAll();
      request.onsuccess = () => {
        const docs = Array.isArray(request.result) ? (request.result as IngestedDocument[]) : [];
        if (docs.length === 0 && memoryDocuments.size > 0) {
          resolve(
            Array.from(memoryDocuments.values())
              .map(cloneDocument)
              .sort((a, b) => (b.lastReadTimestamp ?? b.createdAt) - (a.lastReadTimestamp ?? a.createdAt))
          );
          return;
        }
        for (const doc of docs) {
          memoryDocuments.set(doc.id, cloneDocument(doc));
        }
        resolve(
          docs
            .map(cloneDocument)
            .sort((a, b) => (b.lastReadTimestamp ?? b.createdAt) - (a.lastReadTimestamp ?? a.createdAt))
        );
      };
      request.onerror = () => {
        resolve(
          Array.from(memoryDocuments.values())
            .map(cloneDocument)
            .sort((a, b) => (b.lastReadTimestamp ?? b.createdAt) - (a.lastReadTimestamp ?? a.createdAt))
        );
      };
    } catch {
      resolve(
        Array.from(memoryDocuments.values())
          .map(cloneDocument)
          .sort((a, b) => (b.lastReadTimestamp ?? b.createdAt) - (a.lastReadTimestamp ?? a.createdAt))
      );
    }
  });
}

export async function getTokenizedPayloadFromDb(
  documentId: string
): Promise<TokenizedPayload | null> {
  const inMemory = memoryTokenizedPayloads.get(documentId);
  const db = await openDatabase();
  if (!db) {
    return inMemory ?? null;
  }

  return new Promise<TokenizedPayload | null>((resolve) => {
    try {
      const tx = db.transaction([TOKENIZED_PAYLOADS_STORE], 'readonly');
      const request = tx.objectStore(TOKENIZED_PAYLOADS_STORE).get(documentId);
      request.onsuccess = () => {
        const result = (request.result as TokenizedPayload | undefined) ?? inMemory ?? null;
        if (result) {
          memoryTokenizedPayloads.set(documentId, result);
        }
        resolve(result);
      };
      request.onerror = () => {
        resolve(inMemory ?? null);
      };
    } catch {
      resolve(inMemory ?? null);
    }
  });
}

export async function deleteDocumentFromDb(id: string): Promise<void> {
  memoryDocuments.delete(id);
  memoryTokenizedPayloads.delete(id);

  const db = await openDatabase();
  if (!db) {
    return;
  }

  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([DOCUMENTS_STORE, TOKENIZED_PAYLOADS_STORE], 'readwrite');
      tx.objectStore(DOCUMENTS_STORE).delete(id);
      tx.objectStore(TOKENIZED_PAYLOADS_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearAllDocumentsFromDb(): Promise<void> {
  memoryDocuments.clear();
  memoryTokenizedPayloads.clear();

  const db = await openDatabase();
  if (!db) {
    return;
  }

  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([DOCUMENTS_STORE, TOKENIZED_PAYLOADS_STORE], 'readwrite');
      tx.objectStore(DOCUMENTS_STORE).clear();
      tx.objectStore(TOKENIZED_PAYLOADS_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
