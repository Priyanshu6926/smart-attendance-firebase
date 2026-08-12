// ============================================================
// firebase-config.js  –  Firebase SDK initialization
// Uses Firebase JS SDK v10 (modular / ESM)
// ============================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js";
import { getAuth, GoogleAuthProvider } from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc,
  collection, query, where, orderBy, limit, startAfter,
  onSnapshot, getDocs, addDoc, Timestamp
}  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";

// ── Your Firebase project config ────────────────────────────
const firebaseConfig = {
  apiKey:            "AIzaSyCGQHQDxr_9QqkiRvKOir5hSjtZ85tZoUk",
  authDomain:        "student-2-5d7d6.firebaseapp.com",
  projectId:         "student-2-5d7d6",
  storageBucket:     "student-2-5d7d6.firebasestorage.app",
  messagingSenderId: "908144097647",
  appId:             "1:908144097647:web:a140ec345c68481fddd09a",
  measurementId:     "G-QBP16P10KS"
};
// ────────────────────────────────────────────────────────────

const app            = initializeApp(firebaseConfig);
const auth           = getAuth(app);
const db             = getFirestore(app);
const googleProvider = new GoogleAuthProvider();

export {
  app, auth, db, googleProvider,
  doc, getDoc, setDoc, updateDoc, deleteDoc,
  collection, query, where, orderBy, limit, startAfter,
  onSnapshot, getDocs, addDoc, Timestamp
};



