// ============================================================
// js/auth.js  –  Login / Signup logic
// ============================================================

import { auth, db }   from '../firebase-config.js';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import { doc, setDoc, getDoc }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";

// ── Constants ────────────────────────────────────────────────
const ADMIN_PASSCODE = "admin123"; // Change this in production!

// ── DOM refs ─────────────────────────────────────────────────
const loader        = document.getElementById('global-loader');
const authContainer = document.getElementById('auth-container');
const alertBox      = document.getElementById('auth-alert');
const loginForm     = document.getElementById('login-form');
const signupForm    = document.getElementById('signup-form');
const loginBtn      = document.getElementById('login-btn');
const signupBtn     = document.getElementById('signup-btn');

// ── State ─────────────────────────────────────────────────────
let selectedRole = 'student';

// ── If already logged in → redirect ──────────────────────────
onAuthStateChanged(auth, async user => {
  if (user) {
    const snap = await getDoc(doc(db, 'users', user.uid));
    if (snap.exists()) {
      redirect(snap.data().role);
      return;
    }
  }
  loader.classList.add('hidden');
  authContainer.classList.remove('hidden');
});

// ── Tab switching ─────────────────────────────────────────────
window.switchTab = (tab) => {
  const isLogin = tab === 'login';
  document.getElementById('tab-login') .classList.toggle('active',  isLogin);
  document.getElementById('tab-signup').classList.toggle('active', !isLogin);
  loginForm .classList.toggle('hidden',  !isLogin);
  signupForm.classList.toggle('hidden',   isLogin);
  clearAlert();
};

// ── Role selection ────────────────────────────────────────────
window.selectRole = (role) => {
  selectedRole = role;
  document.getElementById('role-student').classList.toggle('selected', role === 'student');
  document.getElementById('role-admin')  .classList.toggle('selected', role === 'admin');
  document.getElementById('admin-code-group').classList.toggle('hidden', role !== 'admin');
};

// ── Login ─────────────────────────────────────────────────────
loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();

  const email    = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;

  if (!email || !password) { showAlert('Please fill in all fields.', 'error'); return; }

  setLoading(loginBtn, true);
  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    const snap = await getDoc(doc(db, 'users', cred.user.uid));
    if (snap.exists()) {
      showAlert('Login successful! Redirecting…', 'success');
      setTimeout(() => redirect(snap.data().role), 800);
    } else {
      showAlert('User profile not found. Please sign up.', 'error');
    }
  } catch (err) {
    showAlert(friendlyError(err.code), 'error');
  } finally {
    setLoading(loginBtn, false);
  }
});

// ── Sign Up ───────────────────────────────────────────────────
signupForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();

  const name     = document.getElementById('signup-name').value.trim();
  const email    = document.getElementById('signup-email').value.trim();
  const password = document.getElementById('signup-password').value;
  const code     = document.getElementById('admin-code').value;

  // Validate
  if (!name || !email || !password) { showAlert('Please fill in all fields.', 'error'); return; }
  if (password.length < 6)          { showAlert('Password must be at least 6 characters.', 'error'); return; }
  if (selectedRole === 'admin' && code !== ADMIN_PASSCODE) {
    showAlert('Invalid admin passcode.', 'error'); return;
  }

  setLoading(signupBtn, true);
  try {
    // Create auth user
    const cred = await createUserWithEmailAndPassword(auth, email, password);

    // Save profile in Firestore
    await setDoc(doc(db, 'users', cred.user.uid), {
      uid:       cred.user.uid,
      name:      name,
      email:     email,
      role:      selectedRole,
      createdAt: new Date().toISOString()
    });

    showAlert('Account created! Redirecting…', 'success');
    setTimeout(() => redirect(selectedRole), 900);
  } catch (err) {
    showAlert(friendlyError(err.code), 'error');
  } finally {
    setLoading(signupBtn, false);
  }
});

// ── Helpers ───────────────────────────────────────────────────
function redirect(role) {
  window.location.href = role === 'admin' ? 'admin.html' : 'student.html';
}

function showAlert(msg, type = 'error') {
  const icons = { error: '⚠️', success: '✅', info: 'ℹ️' };
  alertBox.innerHTML = `<div class="alert alert-${type}">${icons[type]} ${msg}</div>`;
}
function clearAlert() { alertBox.innerHTML = ''; }

function setLoading(btn, loading) {
  btn.disabled = loading;
  btn.innerHTML = loading
    ? `<span class="loader"></span> Please wait…`
    : btn.id === 'login-btn' ? 'Sign In' : 'Create Account';
}

function friendlyError(code) {
  const map = {
    'auth/user-not-found':       'No account found with this email.',
    'auth/wrong-password':       'Incorrect password.',
    'auth/email-already-in-use': 'This email is already registered.',
    'auth/invalid-email':        'Invalid email address.',
    'auth/weak-password':        'Password is too weak (min 6 characters).',
    'auth/too-many-requests':    'Too many attempts. Please try again later.',
    'auth/network-request-failed': 'Network error. Check your connection.',
  };
  return map[code] || 'Something went wrong. Please try again.';
}
