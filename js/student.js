// ============================================================
// js/student.js  –  Student Dashboard Logic (v3)
// Session gate: student can only mark when admin opens a session.
// Subject-aware: duplicate check per (userId, date, subject).
// ============================================================

import { auth, db } from '../firebase-config.js';
import { onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import {
  doc, getDoc, collection, addDoc, query, where, orderBy,
  onSnapshot, Timestamp, getDocs
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";

// ── DOM refs ──────────────────────────────────────────────────
const loader        = document.getElementById('global-loader');
const app           = document.getElementById('app');
const markBtn       = document.getElementById('mark-btn');
const markAlert     = document.getElementById('mark-alert');
const markStatusMsg = document.getElementById('mark-status-msg');
const historyTbody  = document.getElementById('history-tbody');
const totalDaysEl   = document.getElementById('total-days');
const presentDaysEl = document.getElementById('present-days');
const pctDisplayEl  = document.getElementById('pct-display');
const pctLabelEl    = document.getElementById('pct-label');
const progressFill  = document.getElementById('progress-fill');
const studentNameEl = document.getElementById('student-name');
const todayLabelEl  = document.getElementById('today-label');
const statusBadge   = document.getElementById('attendance-status-badge');

// ── State ─────────────────────────────────────────────────────
let currentUser     = null;
let sessionData     = null;   // full session document data
let sessionIsOpen   = false;
let ownRecords      = [];     // student's own attendance docs
let unsubAttendance = null;
let unsubSession    = null;

// ── Clock ─────────────────────────────────────────────────────
function startClock() {
  const tick = () => {
    document.getElementById('clock').textContent = new Date().toLocaleTimeString('en-IN');
  };
  tick(); setInterval(tick, 1000);
}

// ── Auth guard ────────────────────────────────────────────────
onAuthStateChanged(auth, async user => {
  if (!user) { window.location.href = 'login.html'; return; }
  const snap = await getDoc(doc(db, 'users', user.uid));
  if (!snap.exists() || snap.data().role !== 'student') {
    await signOut(auth); window.location.href = 'login.html'; return;
  }
  currentUser = { ...snap.data(), uid: user.uid };
  initDashboard();
});

// ── Dashboard init ────────────────────────────────────────────
function initDashboard() {
  loader.classList.add('hidden');
  app.classList.remove('hidden');
  startClock();

  const today = todayString();
  studentNameEl.textContent = currentUser.name;
  todayLabelEl.textContent  = `Today: ${formatDateDisplay(today)}`;

  subscribeSession();
  subscribeAttendance();
}

// ── Session listener ──────────────────────────────────────────
function subscribeSession() {
  const sessionRef = doc(db, 'settings', 'attendanceSession');
  unsubSession = onSnapshot(sessionRef, snap => {
    sessionData   = snap.exists() ? snap.data() : null;
    sessionIsOpen = sessionData?.isOpen === true;
    updateMarkButton();
  });
}

// ── Attendance listener ───────────────────────────────────────
function subscribeAttendance() {
  // No orderBy — avoids requiring a composite Firestore index.
  // We sort client-side instead.
  const q = query(
    collection(db, 'attendance'),
    where('userId', '==', currentUser.uid)
  );
  unsubAttendance = onSnapshot(q, snap => {
    // Sort by date descending on the client
    ownRecords = snap.docs
      .map(d => d.data())
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    renderHistory(ownRecords);
    computeStats(ownRecords);
    updateMarkButton(); // re-check if today+subject already marked
  }, err => {
    console.error('Attendance listener error:', err.message);
  });
}

// ── Determine if already marked for the ACTIVE session ────────
function alreadyMarkedSession() {
  if (!sessionData) return false;
  return ownRecords.some(
    r => r.date === sessionData.date
      && (r.subject || '').toLowerCase() === (sessionData.subject || '').toLowerCase()
  );
}

// ── Button state ──────────────────────────────────────────────
function updateMarkButton() {
  const marked = alreadyMarkedSession();

  if (marked) {
    markBtn.disabled = true;
    markBtn.innerHTML = `<span class="emoji">✔️</span>Already Marked`;
    markStatusMsg.textContent = `Marked for "${sessionData?.subject}" on ${formatDateDisplay(sessionData?.date)}.`;
    statusBadge.textContent   = '✅ Present';
    statusBadge.className     = 'badge badge-success';
  } else if (!sessionIsOpen) {
    markBtn.disabled = true;
    markBtn.innerHTML = `<span class="emoji">🔒</span>Session Closed`;
    markStatusMsg.textContent = 'Waiting for admin to start an attendance session.';
    statusBadge.textContent   = '🔒 Session Closed';
    statusBadge.className     = 'badge badge-primary';
  } else {
    // Session open and not yet marked
    markBtn.disabled = false;
    markBtn.innerHTML = `<span class="emoji">✅</span>Mark Present`;
    markStatusMsg.textContent = `Session open: "${sessionData?.subject}" — ${formatDateDisplay(sessionData?.date)}`;
    statusBadge.textContent   = '⏳ Not Marked Yet';
    statusBadge.className     = 'badge badge-danger';
  }
}

// ── Mark attendance ───────────────────────────────────────────
window.attendanceApp = {
  async markAttendance() {
    clearAlert(markAlert);

    if (!sessionIsOpen || !sessionData) {
      showAlert(markAlert, '🔒 Attendance session is not open.', 'error');
      return;
    }
    if (alreadyMarkedSession()) {
      showAlert(markAlert, `⚠️ Already marked for "${sessionData.subject}" on ${sessionData.date}.`, 'error');
      return;
    }

    // Final server-side duplicate check
    const q = query(
      collection(db, 'attendance'),
      where('userId',  '==', currentUser.uid),
      where('date',    '==', sessionData.date),
      where('subject', '==', sessionData.subject)
    );
    const existing = await getDocs(q);
    if (!existing.empty) {
      showAlert(markAlert, '⚠️ Attendance already marked for this session.', 'error');
      updateMarkButton();
      return;
    }

    markBtn.disabled = true;
    markBtn.innerHTML = `<span class="loader"></span><span style="font-size:.85rem">Saving…</span>`;

    try {
      await addDoc(collection(db, 'attendance'), {
        userId:    currentUser.uid,
        userName:  currentUser.name,
        userEmail: currentUser.email,
        subject:   sessionData.subject,
        date:      sessionData.date,
        status:    'Present',
        timestamp: Timestamp.now()
      });
      showAlert(markAlert, `✅ Marked Present for "${sessionData.subject}"!`, 'success');
      updateMarkButton();
    } catch (err) {
      showAlert(markAlert, `❌ Failed: ${err.message}`, 'error');
      updateMarkButton();
    }
  },

  async logout() {
    if (unsubAttendance) unsubAttendance();
    if (unsubSession)    unsubSession();
    await signOut(auth);
    window.location.href = 'login.html';
  }
};

// ── Render history ────────────────────────────────────────────
function renderHistory(records) {
  if (records.length === 0) {
    historyTbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted" style="padding:2rem;">No attendance records yet.</td></tr>`;
    return;
  }
  historyTbody.innerHTML = records.map((r, i) => `
    <tr>
      <td>${i + 1}</td>
      <td>${escHtml(r.subject || '—')}</td>
      <td>${formatDateDisplay(r.date)}</td>
      <td><span class="badge ${r.status === 'Present' ? 'badge-success' : 'badge-danger'}">${r.status}</span></td>
      <td class="text-muted" style="font-size:.8rem;">${formatTimestamp(r.timestamp)}</td>
    </tr>`).join('');
}

function computeStats(records) {
  const total   = records.length;
  const present = records.filter(r => r.status === 'Present').length;
  const pct     = total === 0 ? 0 : Math.round((present / total) * 100);
  totalDaysEl.textContent   = total;
  presentDaysEl.textContent = present;
  pctDisplayEl.textContent  = `${pct}%`;
  pctLabelEl.textContent    = `${pct}%`;
  progressFill.style.width  = `${pct}%`;
  progressFill.style.background =
    pct >= 75 ? 'linear-gradient(90deg,var(--success),#34d399)'
    : pct >= 50 ? 'linear-gradient(90deg,var(--warning),#fbbf24)'
    :             'linear-gradient(90deg,var(--danger),#f87171)';
}

// ── Utility ───────────────────────────────────────────────────
function todayString()  { return new Date().toLocaleDateString('en-CA'); }
function formatDateDisplay(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-IN', { weekday:'short', year:'numeric', month:'short', day:'numeric' });
}
function formatTimestamp(ts) {
  if (!ts) return '—';
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit' });
}
function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
function showAlert(el, msg, type) { el.innerHTML = `<div class="alert alert-${type}">${msg}</div>`; }
function clearAlert(el)           { el.innerHTML = ''; }
