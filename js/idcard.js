// ============================================================
// js/idcard.js  –  Student ID Card Logic
// Auto-fills from Firestore profile, admin can select student
// Printable with clean CSS override
// ============================================================

import { auth, db } from '../firebase-config.js';
import { onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import {
  doc, getDoc, collection, query, where, getDocs
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";

// ── DOM refs ──────────────────────────────────────────────────
const loader   = document.getElementById('global-loader');
const app      = document.getElementById('app');
const backLink = document.getElementById('back-link');
const navUser  = document.getElementById('nav-user');

// ── State ─────────────────────────────────────────────────────
let currentUser = null;
let currentRole = null;
let isDark      = true;

// ── Auth guard ────────────────────────────────────────────────
onAuthStateChanged(auth, async user => {
  if (!user) { window.location.href = 'login.html'; return; }
  const snap = await getDoc(doc(db, 'users', user.uid));
  if (!snap.exists()) { await signOut(auth); window.location.href = 'login.html'; return; }
  currentUser = { ...snap.data(), uid: user.uid };
  currentRole = currentUser.role;
  navUser.textContent = currentUser.name;
  backLink.href = currentRole === 'admin' ? 'admin.html' : 'student.html';

  // Set default year in input
  const now = new Date();
  document.getElementById('year-input').value = `${now.getFullYear()-1}–${now.getFullYear()}`;

  loader.classList.add('hidden');
  app.classList.remove('hidden');

  if (currentRole === 'admin') {
    document.getElementById('student-selector-row').classList.remove('hidden');
    await populateSelector();
  } else {
    document.getElementById('student-selector-row').classList.add('hidden');
    loadCard(currentUser.uid);
  }
});

// ── Populate admin student selector ───────────────────────────
async function populateSelector() {
  const snap    = await getDocs(query(collection(db, 'users'), where('role','==','student')));
  const students= snap.docs.map(d => ({ uid: d.id, ...d.data() })).sort((a,b) => a.name.localeCompare(b.name));
  const sel     = document.getElementById('student-sel');
  sel.innerHTML = '<option value="">— Select Student —</option>' +
    students.map(s => `<option value="${s.uid}">${escHtml(s.name)} — ${escHtml(s.rollNumber||s.email)}</option>`).join('');
}

// ── Load Card ─────────────────────────────────────────────────
async function loadCard(uid) {
  if (!uid) return;
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) return;
  const s = snap.data();

  const initials = (s.name||'?').split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase();
  const year     = document.getElementById('year-input')?.value  || `${new Date().getFullYear()-1}–${new Date().getFullYear()}`;
  const branch   = document.getElementById('branch-input')?.value.trim() || 'Not Specified';
  const studyYr  = document.getElementById('studyyear-input')?.value || '3rd Year';

  document.getElementById('card-photo').textContent    = initials;
  document.getElementById('card-name').textContent     = s.name    || '—';
  document.getElementById('card-roll').textContent     = s.rollNumber || '—';
  document.getElementById('card-email').textContent    = s.email   || '—';
  document.getElementById('card-year').textContent     = `${studyYr} · ${branch}`;
  document.getElementById('card-validity').textContent = year;
  document.getElementById('inst-name').textContent     = document.getElementById('inst-input')?.value.trim() || 'Smart Attendance System';

  // Generate deterministic barcode from roll number
  renderBarcode(s.rollNumber || uid);
}

// ── Live update from inputs ───────────────────────────────────
function updateCard() {
  const uid = currentRole === 'admin'
    ? document.getElementById('student-sel')?.value
    : currentUser?.uid;
  if (uid) loadCard(uid);
}

// ── Barcode (visual simulation) ───────────────────────────────
function renderBarcode(seed) {
  const container = document.getElementById('card-barcode');
  const heights   = [28,20,24,28,16,28,20,28,18,24,28,16,20,28,24,18,28,20,24,28,16,22,28,18,20];
  // Hash seed into deterministic pattern
  const hash = [...(seed||'0')].reduce((a,c) => ((a<<5)-a)+c.charCodeAt(0), 0);
  container.innerHTML = heights.map((h, i) => {
    const adj = h + (Math.abs((hash >> i) & 7) - 3);
    return `<span style="height:${Math.max(10,adj)}px;"></span>`;
  }).join('');
}

// ── Theme toggle ──────────────────────────────────────────────
function toggleTheme() {
  isDark = !isDark;
  const card = document.getElementById('id-card');
  const btn  = document.getElementById('theme-toggle-btn');
  if (isDark) {
    card.style.background = 'linear-gradient(145deg, #12122a, #0a0a1e)';
    card.style.color       = '#f1f5f9';
    btn.textContent        = '🌙 Dark Card';
  } else {
    card.style.background  = '#ffffff';
    card.style.color        = '#1e293b';
    btn.textContent         = '☀️ Light Card';
  }
}

// ── Public API ────────────────────────────────────────────────
window.idApp = {
  loadCard, updateCard, toggleTheme,
  async logout() { await signOut(auth); window.location.href = 'login.html'; }
};

// ── Utility ───────────────────────────────────────────────────
function escHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
