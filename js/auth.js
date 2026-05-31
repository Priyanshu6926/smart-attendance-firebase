// ============================================================
// js/auth.js  –  Login / Signup / Forgot Password Logic
// ============================================================

import { auth, db } from '../firebase-config.js';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import { doc, setDoc, getDoc }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";

// ── Constants ─────────────────────────────────────────────────
// NOTE: In production, move this to server-side validation or Firebase Functions
const ADMIN_PASSCODE = "admin123";

// ── DOM refs ──────────────────────────────────────────────────
const loader        = document.getElementById('global-loader');
const authContainer = document.getElementById('auth-container');
const alertBox      = document.getElementById('auth-alert');
const loginForm     = document.getElementById('login-form');
const signupForm    = document.getElementById('signup-form');
const loginBtn      = document.getElementById('login-btn');
const signupBtn     = document.getElementById('signup-btn');
const forgotScreen  = document.getElementById('forgot-screen');
const mainAuth      = document.getElementById('main-auth');
const forgotAlert   = document.getElementById('forgot-alert');
const forgotBtn     = document.getElementById('forgot-btn');

// ── State ─────────────────────────────────────────────────────
let selectedRole = 'student';

// ── If already logged in → redirect ───────────────────────────
onAuthStateChanged(auth, async user => {
  if (user) {
    const snap = await getDoc(doc(db, 'users', user.uid));
    if (snap.exists()) { redirect(snap.data().role); return; }
  }
  loader.classList.add('hidden');
  authContainer.classList.remove('hidden');
});

// ── Tab switching ──────────────────────────────────────────────
window.switchTab = (tab) => {
  const isLogin = tab === 'login';
  document.getElementById('tab-login') .classList.toggle('active',  isLogin);
  document.getElementById('tab-signup').classList.toggle('active', !isLogin);
  loginForm .classList.toggle('hidden', !isLogin);
  signupForm.classList.toggle('hidden',  isLogin);
  clearAlert();
};

// ── Role selection ─────────────────────────────────────────────
window.selectRole = (role) => {
  selectedRole = role;
  document.getElementById('role-student').classList.toggle('selected', role === 'student');
  document.getElementById('role-admin')  .classList.toggle('selected', role === 'admin');
  document.getElementById('admin-code-group').classList.toggle('hidden', role !== 'admin');
  document.getElementById('roll-group')      .classList.toggle('hidden', role !== 'student');
};

// ── Forgot Password screen ─────────────────────────────────────
window.showForgot = (show) => {
  forgotScreen.classList.toggle('hidden', !show);
  mainAuth    .classList.toggle('hidden',  show);
  if (!show) forgotAlert.innerHTML = '';
};

window.sendReset = async () => {
  const email = document.getElementById('forgot-email').value.trim();
  if (!email) {
    forgotAlert.innerHTML = `<div class="alert alert-error">⚠️ Please enter your email.</div>`;
    return;
  }
  forgotBtn.disabled = true;
  forgotBtn.innerHTML = '<span class="loader"></span> Sending…';
  try {
    await sendPasswordResetEmail(auth, email);
    forgotAlert.innerHTML = `<div class="alert alert-success">✅ Reset link sent! Check your inbox.</div>`;
    showToast('Reset email sent. Check your inbox.', 'success');
  } catch (err) {
    forgotAlert.innerHTML = `<div class="alert alert-error">⚠️ ${friendlyError(err.code)}</div>`;
  } finally {
    forgotBtn.disabled = false;
    forgotBtn.textContent = 'Send Reset Link';
  }
};

// ── Login ──────────────────────────────────────────────────────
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
      showToast('Welcome back! Redirecting…', 'success');
      setTimeout(() => redirect(snap.data().role), 900);
    } else {
      showAlert('User profile not found. Please sign up.', 'error');
    }
  } catch (err) {
    showAlert(friendlyError(err.code), 'error');
  } finally {
    setLoading(loginBtn, false);
  }
});

// ── Sign Up ────────────────────────────────────────────────────
signupForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();

  const name     = document.getElementById('signup-name').value.trim();
  const email    = document.getElementById('signup-email').value.trim();
  const password = document.getElementById('signup-password').value;
  const code     = document.getElementById('admin-code').value;
  const roll     = document.getElementById('signup-roll')?.value.trim() || '';

  if (!name || !email || !password) { showAlert('Please fill in all fields.', 'error'); return; }
  if (password.length < 6)          { showAlert('Password must be at least 6 characters.', 'error'); return; }
  if (selectedRole === 'student' && !roll) { showAlert('Please enter your roll number.', 'error'); return; }
  if (selectedRole === 'admin' && code !== ADMIN_PASSCODE) {
    showAlert('Invalid admin passcode.', 'error'); return;
  }

  setLoading(signupBtn, true);
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);

    // Build profile object
    const profile = {
      uid:       cred.user.uid,
      name:      name,
      email:     email,
      role:      selectedRole,
      createdAt: new Date().toISOString()
    };
    if (selectedRole === 'student') profile.rollNumber = roll;

    await setDoc(doc(db, 'users', cred.user.uid), profile);

    showAlert('Account created! Redirecting…', 'success');
    showToast(`Welcome, ${name}! Redirecting to dashboard…`, 'success');
    setTimeout(() => redirect(selectedRole), 1000);
  } catch (err) {
    showAlert(friendlyError(err.code), 'error');
  } finally {
    setLoading(signupBtn, false);
  }
});

// ── Helpers ────────────────────────────────────────────────────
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
    : btn.id === 'login-btn' ? 'Sign In →' : 'Create Account';
}

function friendlyError(code) {
  const map = {
    'auth/user-not-found':          'No account found with this email.',
    'auth/wrong-password':          'Incorrect password. Try again.',
    'auth/invalid-credential':      'Invalid email or password.',
    'auth/email-already-in-use':    'This email is already registered.',
    'auth/invalid-email':           'Invalid email address.',
    'auth/weak-password':           'Password is too weak (min 6 characters).',
    'auth/too-many-requests':       'Too many attempts. Please try again later.',
    'auth/network-request-failed':  'Network error. Check your connection.',
    'auth/missing-email':           'Please enter your email address.',
  };
  return map[code] || 'Something went wrong. Please try again.';
}

// ── Toast Notification System ──────────────────────────────────
function showToast(message, type = 'info', duration = 4000) {
  const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `
    <span class="toast-icon">${icons[type]}</span>
    <span class="toast-msg">${message}</span>
    <button class="toast-close" onclick="this.parentElement.remove()">✕</button>
    <div class="toast-progress" style="animation-duration:${duration}ms"></div>
  `;
  container.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('toast-hide');
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

window.showToast = showToast;
