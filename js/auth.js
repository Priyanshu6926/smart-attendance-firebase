// ============================================================
// js/auth.js  –  Login / Signup / Forgot Password Logic
// ============================================================

import { auth, db, googleProvider, doc, setDoc, getDoc } from '../firebase-config.js';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  onAuthStateChanged,
  sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import { showToast } from './toast.js';
import { escHtml } from './utils.js';

// ── Constants ─────────────────────────────────────────────────
const ADMIN_PASSCODE = "admin123";


// ── DOM refs ──────────────────────────────────────────────────
const loader        = document.getElementById('global-loader');
const authContainer = document.getElementById('auth-container');
const alertBox      = document.getElementById('auth-alert');
const loginForm     = document.getElementById('login-form');
const signupForm    = document.getElementById('signup-form');
const loginBtn      = document.getElementById('login-btn');
const signupBtn     = document.getElementById('signup-btn');
const googleBtn     = document.getElementById('google-btn');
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

// ── Global Handlers (authApp alias) ──────────────────────────────────
window.switchTab = (tab) => {
  const isLogin = tab === 'login';
  const tabLogin = document.getElementById('tab-login');
  const tabSignup = document.getElementById('tab-signup');
  if (tabLogin) tabLogin.classList.toggle('active', isLogin);
  if (tabSignup) tabSignup.classList.toggle('active', !isLogin);
  if (loginForm) loginForm.classList.toggle('hidden', !isLogin);
  if (signupForm) signupForm.classList.toggle('hidden', isLogin);
  clearAlert();
};

window.selectRole = (role) => {
  selectedRole = role;
  const roleStudent = document.getElementById('role-student');
  const roleAdmin = document.getElementById('role-admin');
  const adminGroup = document.getElementById('admin-code-group') || document.getElementById('signup-admin-passcode-group');
  const rollGroup = document.getElementById('roll-group') || document.getElementById('signup-roll-group');

  if (roleStudent) roleStudent.classList.toggle('selected', role === 'student');
  if (roleAdmin) roleAdmin.classList.toggle('selected', role === 'admin');
  if (adminGroup) adminGroup.classList.toggle('hidden', role !== 'admin');
  if (rollGroup) rollGroup.classList.toggle('hidden', role !== 'student');
};

window.showForgot = (show) => {
  const modal = document.getElementById('forgot-modal');
  if (modal) modal.classList.toggle('hidden', !show);
  if (forgotScreen) forgotScreen.classList.toggle('hidden', !show);
  if (mainAuth) mainAuth.classList.toggle('hidden', show);
  if (!show && forgotAlert) forgotAlert.innerHTML = '';
};

window.authApp = {
  switchTab: window.switchTab,
  selectRole: window.selectRole,
  showForgot: window.showForgot,
  openForgotModal: () => window.showForgot(true),
  closeForgotModal: () => window.showForgot(false),
  sendReset: window.sendReset,
  resetPassword: window.sendReset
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
    if (selectedRole === 'admin')   profile.adminCode  = code;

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

// ── Google Sign-In ─────────────────────────────────────────────
window.signInWithGoogle = async () => {
  clearAlert();
  let targetRole = selectedRole;
  let adminCodeVal = '';

  if (selectedRole === 'admin') {
    const codeInput = document.getElementById('admin-code');
    adminCodeVal = codeInput ? codeInput.value.trim() : '';
    if (adminCodeVal !== ADMIN_PASSCODE) {
      showAlert('To register as Admin via Google, please switch to Sign Up tab and enter the correct Admin Passcode.', 'error');
      return;
    }
  }

  if (googleBtn) {
    googleBtn.disabled = true;
    googleBtn.innerHTML = '<span class="loader"></span> Connecting to Google…';
  }

  try {
    const cred = await signInWithPopup(auth, googleProvider);
    const userDocRef = doc(db, 'users', cred.user.uid);
    const snap = await getDoc(userDocRef);

    let role = targetRole;

    if (!snap.exists()) {
      // First-time Google user onboarding into Firestore
      const profile = {
        uid:       cred.user.uid,
        name:      cred.user.displayName || cred.user.email.split('@')[0],
        email:     cred.user.email,
        role:      targetRole,
        createdAt: new Date().toISOString()
      };
      if (targetRole === 'student') profile.rollNumber = '';
      if (targetRole === 'admin')   profile.adminCode  = adminCodeVal;
      if (cred.user.photoURL)         profile.photoURL   = cred.user.photoURL;

      await setDoc(userDocRef, profile);
      showToast(`Welcome, ${profile.name}! Account created.`, 'success');
    } else {
      const userData = snap.data();
      role = userData.role || 'student';
      showToast(`Welcome back, ${userData.name || 'User'}!`, 'success');
    }

    showAlert('Google sign-in successful! Redirecting…', 'success');
    setTimeout(() => redirect(role), 800);
  } catch (err) {
    console.error("Google Sign-In Error:", err);
    if (err.code !== 'auth/popup-closed-by-user') {
      showAlert(friendlyError(err.code, err), 'error');
    } else {
      clearAlert();
    }
  } finally {
    if (googleBtn) {
      googleBtn.disabled = false;
      googleBtn.innerHTML = `
        <svg class="google-icon" width="18" height="18" viewBox="0 0 24 24">
          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
        </svg>
        Continue with Google
      `;
    }
  }
};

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

function friendlyError(code, err) {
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
    'auth/popup-closed-by-user':    'Google sign-in window closed before completing.',
    'auth/popup-blocked':           'Sign-in popup was blocked by browser. Please allow popups for this site.',
    'auth/cancelled-popup-request': 'Sign-in process cancelled.',
    'auth/account-exists-with-different-credential': 'An account already exists with this email address.',
    'auth/operation-not-allowed':   'Google Sign-In is not enabled in Firebase Console. Go to Firebase Console → Authentication → Sign-in method and enable Google.',
    'auth/unauthorized-domain':     'Domain not authorized. Add your host (e.g. 127.0.0.1 or localhost) in Firebase Console → Authentication → Settings → Authorized domains.',
    'auth/invalid-api-key':         'Invalid Firebase API key in firebase-config.js.',
    'permission-denied':            'Firestore permission denied. Check security rules or admin passcode.',
  };
  if (code && map[code]) return map[code];
  if (err && err.message) return err.message;
  return `Error (${code || 'unknown'}): Check browser console for details.`;
}

