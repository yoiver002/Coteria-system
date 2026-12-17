import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  GoogleAuthProvider,
  signInWithPopup,
  signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  setDoc,
  deleteDoc,
  collection,
  onSnapshot,
  serverTimestamp,
  writeBatch
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDFRyCNGbkbqWuxF7F2j16UnYrqbnjWPyw",
  authDomain: "coteria-ve.firebaseapp.com",
  projectId: "coteria-ve",
  storageBucket: "coteria-ve.firebasestorage.app",
  messagingSenderId: "761225334700",
  appId: "1:761225334700:web:a584deb97bd4b130b27409"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);

let dbInstance;
try {
  dbInstance = initializeFirestore(app, {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager()
    })
  });
} catch {
  dbInstance = getFirestore(app);
}
export const db = dbInstance;

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

// --- Autenticación ---
export const observeAuth = (callback) => onAuthStateChanged(auth, callback);

export const loginWithEmail = (email, password) =>
  signInWithEmailAndPassword(auth, email, password);

export const registerWithEmail = (email, password) =>
  createUserWithEmailAndPassword(auth, email, password);

export const resetPassword = (email) =>
  sendPasswordResetEmail(auth, email);

export const loginWithGoogle = () =>
  signInWithPopup(auth, googleProvider);

export const logout = () => signOut(auth);

// --- Firestore (aislado por usuario: users/{uid}/...) ---
export const saveUserDoc = (uid, colName, docId, data) =>
  setDoc(
    doc(db, "users", uid, colName, String(docId)),
    { ...data, updatedAt: serverTimestamp() },
    { merge: true }
  );

export const deleteUserDoc = (uid, colName, docId) =>
  deleteDoc(doc(db, "users", uid, colName, String(docId)));

export const subscribeUserDoc = (uid, colName, docId, onChange, onError) =>
  onSnapshot(
    doc(db, "users", uid, colName, String(docId)),
    { includeMetadataChanges: true },
    (snap) => {
      const data = snap.exists() ? { id: snap.id, ...snap.data() } : null;
      onChange(data, {
        hasPendingWrites: snap.metadata.hasPendingWrites,
        fromCache: snap.metadata.fromCache
      });
    },
    onError
  );

export const subscribeUserCollection = (uid, colName, onChange, onError) =>
  onSnapshot(
    collection(db, "users", uid, colName),
    { includeMetadataChanges: true },
    (snap) => {
      const items = snap.docs.map((d) => ({ ...d.data(), _docId: d.id }));
      onChange(items, {
        hasPendingWrites: snap.metadata.hasPendingWrites,
        fromCache: snap.metadata.fromCache
      });
    },
    onError
  );

export async function replaceUserCollection(uid, colName, items, existingDocIds, getDocId) {
  const newIds = new Set(items.map((item) => String(getDocId(item))));
  const ops = [];

  existingDocIds.forEach((oldId) => {
    const idStr = String(oldId);
    if (!newIds.has(idStr)) {
      ops.push({ type: "delete", ref: doc(db, "users", uid, colName, idStr) });
    }
  });

  items.forEach((item) => {
    const idStr = String(getDocId(item));
    ops.push({
      type: "set",
      ref: doc(db, "users", uid, colName, idStr),
      data: { ...item, updatedAt: serverTimestamp() }
    });
  });

  const CHUNK_SIZE = 450;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    ops.slice(i, i + CHUNK_SIZE).forEach((op) => {
      if (op.type === "delete") {
        batch.delete(op.ref);
      } else {
        batch.set(op.ref, op.data);
      }
    });
    await batch.commit();
  }
}
