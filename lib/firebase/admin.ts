import { createHash } from 'crypto';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

// Server-only Firestore access for the API routes. The admin SDK bypasses
// Firestore security rules, so the project's rules should deny all client access.
//
// Credentials (from a Firebase service-account key):
//   FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY
// When running against the local emulator (FIRESTORE_EMULATOR_HOST set) only
// FIREBASE_PROJECT_ID is needed.

let cached: Firestore | null | undefined;

export function getDb(): Firestore | null {
  if (cached !== undefined) return cached;

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  const emulator = !!process.env.FIRESTORE_EMULATOR_HOST;

  if (!projectId || (!emulator && (!clientEmail || !privateKey))) {
    cached = null;
    return cached;
  }

  const app = getApps()[0] ?? initializeApp(
    emulator
      ? { projectId }
      : { credential: cert({ projectId, clientEmail, privateKey }), projectId },
  );
  const db = getFirestore(app);
  try { db.settings({ ignoreUndefinedProperties: true }); } catch { /* already configured */ }
  cached = db;
  return cached;
}

// Stable document id for an email so the same person always maps to one record.
// Hashing keeps the address out of the id and avoids characters Firestore rejects.
export function emailDocId(email: string): string {
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}
