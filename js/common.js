// ============================================================
// js/common.js  –  Shared Auth Guard & Logout Utilities
// ============================================================

import { auth, db } from '../firebase-config.js';
import { onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import { doc, getDoc }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";

/**
 * Checks if the user is authenticated and fetches their profile.
 * If unauthorized or if role doesn't match, logs them out and redirects.
 * 
 * @param {string|null} requiredRole - Optional role requirement ('admin' | 'student')
 * @returns {Promise<object>} Resolves with the user profile object (including uid)
 */
export function checkAuthAndGetProfile(requiredRole = null) {
  return new Promise((resolve) => {
    onAuthStateChanged(auth, async user => {
      if (!user) {
        window.location.href = 'login.html';
        resolve(null);
        return;
      }
      try {
        const snap = await getDoc(doc(db, 'users', user.uid));
        if (!snap.exists()) {
          await signOut(auth);
          window.location.href = 'login.html';
          resolve(null);
          return;
        }
        const profile = { ...snap.data(), uid: user.uid };
        if (requiredRole && profile.role !== requiredRole) {
          await signOut(auth);
          window.location.href = 'login.html';
          resolve(null);
          return;
        }
        resolve(profile);
      } catch (err) {
        console.error("Auth check failed:", err);
        await signOut(auth);
        window.location.href = 'login.html';
        resolve(null);
      }
    });
  });
}

/**
 * Cleanly logs out the user after unsubscribing from active Firestore listeners.
 * 
 * @param {Array<Function>} unsubscribes - Array of snapshot unsubscribe functions
 */
export async function logout(unsubscribes = []) {
  if (Array.isArray(unsubscribes)) {
    unsubscribes.forEach(unsub => {
      if (typeof unsub === 'function') {
        try {
          unsub();
        } catch (e) {
          console.warn("Unsubscribe failed:", e);
        }
      }
    });
  }
  try {
    await signOut(auth);
  } catch (err) {
    console.error("Sign out failed:", err);
  }
  window.location.href = 'login.html';
}
