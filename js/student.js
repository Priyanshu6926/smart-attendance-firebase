// ============================================================
// js/student.js  –  Student Dashboard Logic v2.0
// Features: Subject analytics, calendar view, 75% threshold
//           alerts, notifications, toast system
// ============================================================

import { auth, db } from '../firebase-config.js';
import { onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import {
  doc, getDoc, collection, addDoc, query, where, orderBy,
  onSnapshot, Timestamp, getDocs, updateDoc
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";
import { showToast } from './toast.js';

// ── DOM refs ──────────────────────────────────────────────────
const loader        = document.getElementById('global-loader');
const app           = document.getElementById('app');
const markBtn       = document.getElementById('mark-btn');
const markAlert     = document.getElementById('mark-alert');
const markStatusMsg = document.getElementById('mark-status-msg');
const historyTbody  = document.getElementById('history-tbody');
const historyCount  = document.getElementById('history-count');
const totalDaysEl   = document.getElementById('total-days');
const presentDaysEl = document.getElementById('present-days');
const absentDaysEl  = document.getElementById('absent-days');
const pctDisplayEl  = document.getElementById('pct-display');
const studentNameEl = document.getElementById('student-name');
const todayLabelEl  = document.getElementById('today-label');
const rollLabelEl   = document.getElementById('roll-label');
const statusBadge   = document.getElementById('attendance-status-badge');
const thresholdBanner = document.getElementById('threshold-banner');
const sessionStatusBar  = document.getElementById('session-status-bar');
const sessionStatusText = document.getElementById('session-status-text');
const ringFillCircle = document.getElementById('ring-fill-circle');
const ringPct        = document.getElementById('ring-pct');
const notifBadge     = document.getElementById('notif-badge');
const notifDropdown  = document.getElementById('notif-dropdown');
const notifList      = document.getElementById('notif-list');

// ── State ─────────────────────────────────────────────────────
let currentUser     = null;
let sessionData     = null;
let sessionIsOpen   = false;
let ownRecords      = [];
let calendarMonth   = null; // { year, month } (0-indexed month)
let unsubAttendance = null;
let unsubSession    = null;
let unsubNotifs     = null;
let notifUnread     = 0;

// ── Clock ─────────────────────────────────────────────────────
function startClock() {
  const tick = () => {
    document.getElementById('clock').textContent =
      new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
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
  const now   = new Date();
  calendarMonth = { year: now.getFullYear(), month: now.getMonth() };

  studentNameEl.textContent = currentUser.name;
  todayLabelEl.textContent  = `Today: ${formatDateDisplay(today)}`;
  if (currentUser.rollNumber) {
    rollLabelEl.textContent = `Roll No: ${currentUser.rollNumber}`;
  }

  subscribeSession();
  subscribeAttendance();
  subscribeNotifications();
}

// ── Session listener ──────────────────────────────────────────
function subscribeSession() {
  const sessionRef = doc(db, 'settings', 'attendanceSession');
  unsubSession = onSnapshot(sessionRef, snap => {
    sessionData   = snap.exists() ? snap.data() : null;
    sessionIsOpen = sessionData?.isOpen === true;
    updateMarkButton();
    updateSessionBar();
  });
}

function updateSessionBar() {
  if (sessionIsOpen && sessionData) {
    sessionStatusBar.className = 'session-status-bar open';
    sessionStatusText.textContent = `Session open: "${sessionData.subject}" — ${formatDateDisplay(sessionData.date)}`;
  } else {
    sessionStatusBar.className = 'session-status-bar closed';
    sessionStatusText.textContent = 'No active session. Waiting for admin.';
  }
}

// ── Attendance listener ───────────────────────────────────────
function subscribeAttendance() {
  const q = query(collection(db, 'attendance'), where('userId', '==', currentUser.uid));
  unsubAttendance = onSnapshot(q, snap => {
    ownRecords = snap.docs
      .map(d => d.data())
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    renderHistory(ownRecords);
    computeStats(ownRecords);
    renderSubjectAnalytics(ownRecords);
    renderCalendar();
    updateMarkButton();
    checkThreshold(ownRecords);
  }, err => {
    console.error('Attendance listener error:', err.message);
  });
}

// ── Notifications listener ────────────────────────────────────
function subscribeNotifications() {
  const q = query(
    collection(db, 'notifications'),
    where('targetUid', '==', currentUser.uid),
    orderBy('createdAt', 'desc')
  );
  unsubNotifs = onSnapshot(q, snap => {
    const notifs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    notifUnread  = notifs.filter(n => !n.read).length;

    // Update bell badge
    if (notifUnread > 0) {
      notifBadge.textContent = notifUnread > 9 ? '9+' : notifUnread;
      notifBadge.classList.add('show');
    } else {
      notifBadge.classList.remove('show');
    }

    // Render dropdown list
    if (notifs.length === 0) {
      notifList.innerHTML = '<div class="notif-empty">No notifications yet.</div>';
    } else {
      notifList.innerHTML = notifs.map(n => `
        <div class="notif-item ${n.read ? '' : 'unread'}">
          <div class="notif-item-title">${escHtml(n.title || 'Notification')}</div>
          <div class="notif-item-msg">${escHtml(n.message || '')}</div>
          <div class="notif-item-time">${formatTimestamp(n.createdAt)}</div>
        </div>
      `).join('');
    }

    // Show toast for latest unread
    if (notifUnread > 0) {
      const latest = notifs.find(n => !n.read);
      if (latest) showToast(`🔔 ${latest.title}: ${latest.message}`, 'info', 6000);
    }
  }, err => {
    // Notifications query might fail if index not set up yet — fail silently
    console.warn('Notifications listener:', err.message);
  });
}

// ── 75% Threshold check ───────────────────────────────────────
function checkThreshold(records) {
  const total   = records.length;
  const present = records.filter(r => r.status === 'Present').length;
  const pct     = total === 0 ? 100 : Math.round((present / total) * 100);

  if (pct < 75 && total > 0) {
    const deficit = Math.ceil((0.75 * total - present) / (1 - 0.75));
    thresholdBanner.innerHTML = `
      <div class="threshold-banner">
        ⚠️
        <div>
          <strong>Attendance Warning!</strong>
          Your overall attendance is <strong>${pct}%</strong>, which is below the 75% requirement.
          You need to attend <strong>${deficit} more class${deficit !== 1 ? 'es' : ''}</strong> to reach 75%.
        </div>
      </div>`;
    thresholdBanner.classList.remove('hidden');
  } else {
    thresholdBanner.classList.add('hidden');
  }
}

// ── Mark attendance button state ──────────────────────────────
function alreadyMarkedSession() {
  if (!sessionData) return false;
  return ownRecords.some(
    r => r.date === sessionData.date &&
         (r.subject || '').toLowerCase() === (sessionData.subject || '').toLowerCase()
  );
}

function updateMarkButton() {
  const marked = alreadyMarkedSession();

  if (marked) {
    markBtn.disabled = true;
    markBtn.innerHTML = `<span class="emoji">✔️</span>Marked!`;
    markStatusMsg.textContent = `Present for "${sessionData?.subject}" on ${formatDateDisplay(sessionData?.date)}.`;
    statusBadge.textContent   = '✅ Present Today';
    statusBadge.className     = 'badge badge-success';
  } else if (!sessionIsOpen) {
    markBtn.disabled = true;
    markBtn.innerHTML = `<span class="emoji">🔒</span>Session Closed`;
    markStatusMsg.textContent = 'Waiting for admin to open a session.';
    statusBadge.textContent   = '🔒 Session Closed';
    statusBadge.className     = 'badge badge-primary';
  } else {
    markBtn.disabled = false;
    markBtn.innerHTML = `<span class="emoji">✅</span>Mark Present`;
    markStatusMsg.textContent = `Open: "${sessionData?.subject}" — tap to mark`;
    statusBadge.textContent   = '⏳ Not Marked Yet';
    statusBadge.className     = 'badge badge-danger';
  }
}

// ── Compute overall stats + ring ──────────────────────────────
function computeStats(records) {
  const total   = records.length;
  const present = records.filter(r => r.status === 'Present').length;
  const absent  = total - present;
  const pct     = total === 0 ? 0 : Math.round((present / total) * 100);

  totalDaysEl.textContent   = total;
  presentDaysEl.textContent = present;
  absentDaysEl.textContent  = absent;
  pctDisplayEl.textContent  = `${pct}%`;

  // Ring
  const circumference = 2 * Math.PI * 50; // r=50
  const offset = circumference * (1 - pct / 100);
  ringFillCircle.setAttribute('stroke-dasharray', circumference.toFixed(1));
  ringFillCircle.setAttribute('stroke-dashoffset', offset.toFixed(1));
  ringPct.textContent = `${pct}%`;
}

// ── Subject-wise analytics ────────────────────────────────────
function renderSubjectAnalytics(records) {
  const container = document.getElementById('subject-analytics');

  // Group by subject
  const subjects = {};
  records.forEach(r => {
    const sub = r.subject || 'Unknown';
    if (!subjects[sub]) subjects[sub] = { total: 0, present: 0 };
    subjects[sub].total++;
    if (r.status === 'Present') subjects[sub].present++;
  });

  const keys = Object.keys(subjects).sort();
  if (keys.length === 0) {
    container.innerHTML = '<p class="text-muted text-center" style="padding:1.5rem 0;">No data yet.</p>';
    return;
  }

  container.innerHTML = keys.map(sub => {
    const s   = subjects[sub];
    const pct = Math.round((s.present / s.total) * 100);
    const col = pct >= 75 ? 'var(--success)' : pct >= 50 ? 'var(--warning)' : 'var(--danger)';
    const badgeCls = pct >= 75 ? 'badge-success' : pct >= 50 ? 'badge-warning' : 'badge-danger';
    const lbl = pct >= 75 ? '✅ Good' : pct >= 50 ? '⚠️ Low' : '❌ Critical';
    return `
      <div class="subject-row">
        <div class="flex-between mb-1">
          <span class="subject-name">📚 ${escHtml(sub)}</span>
          <span class="badge ${badgeCls}" style="font-size:.7rem;">${pct}%</span>
        </div>
        <div class="subject-meta">
          <span>${s.present}/${s.total} classes</span>
          <span>${lbl}</span>
          ${pct < 75 ? `<span style="color:var(--warning);">Need ${Math.ceil((0.75*s.total - s.present)/(1-0.75))} more</span>` : ''}
        </div>
        <div class="progress-bar-wrapper" style="margin-top:.5rem;">
          <div class="progress-bar-fill" style="width:${pct}%;background:${col};"></div>
        </div>
      </div>`;
  }).join('');
}

// ── Calendar ──────────────────────────────────────────────────
function renderCalendar() {
  const { year, month } = calendarMonth;
  const monthLabel  = new Date(year, month, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  document.getElementById('cal-month-label').textContent = monthLabel;

  const grid     = document.getElementById('calendar-grid');
  const today    = todayString();

  // Build a set of record dates for quick lookup
  const presentDates = new Set(ownRecords.filter(r => r.status === 'Present').map(r => r.date));
  const absentDates  = new Set(ownRecords.filter(r => r.status === 'Absent') .map(r => r.date));

  const firstDay = new Date(year, month, 1).getDay(); // 0 = Sun
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  let html = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d =>
    `<div class="cal-day-name">${d}</div>`
  ).join('');

  // Empty cells before first day
  for (let i = 0; i < firstDay; i++) html += `<div class="cal-day empty"></div>`;

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr  = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const isToday  = dateStr === today;
    let cls = 'cal-day no-class';
    if (presentDates.has(dateStr)) cls = 'cal-day present';
    else if (absentDates.has(dateStr)) cls = 'cal-day absent';
    if (isToday) cls += ' today';
    html += `<div class="${cls}" title="${dateStr}">${d}</div>`;
  }

  grid.innerHTML = html;
}

// ── Render history table ──────────────────────────────────────
function renderHistory(records) {
  historyCount.textContent = `${records.length} record${records.length !== 1 ? 's' : ''}`;
  if (records.length === 0) {
    historyTbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted" style="padding:2rem;">No attendance records yet.</td></tr>`;
    return;
  }
  historyTbody.innerHTML = records.map((r, i) => `
    <tr>
      <td>${i + 1}</td>
      <td><strong>${escHtml(r.subject || '—')}</strong></td>
      <td>${formatDateDisplay(r.date)}</td>
      <td><span class="badge ${r.status === 'Present' ? 'badge-success' : 'badge-danger'}">${r.status}</span></td>
      <td class="text-muted text-sm">${formatTimestamp(r.timestamp)}</td>
    </tr>`).join('');
}

// ── PUBLIC API ────────────────────────────────────────────────
window.studentApp = {
  async markAttendance() {
    clearEl(markAlert);
    if (!sessionIsOpen || !sessionData) {
      showAlert(markAlert, '🔒 Attendance session is not open.', 'error');
      return;
    }
    if (alreadyMarkedSession()) {
      showAlert(markAlert, `⚠️ Already marked for "${sessionData.subject}".`, 'error');
      return;
    }

    // Server-side duplicate check
    const q = query(
      collection(db, 'attendance'),
      where('userId',  '==', currentUser.uid),
      where('date',    '==', sessionData.date),
      where('subject', '==', sessionData.subject)
    );
    const existing = await getDocs(q);
    if (!existing.empty) {
      showAlert(markAlert, '⚠️ Already marked for this session.', 'error');
      updateMarkButton(); return;
    }

    markBtn.disabled = true;
    markBtn.innerHTML = `<span class="loader"></span><span style="font-size:.8rem">Saving…</span>`;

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
      showToast(`✅ Attendance marked for ${sessionData.subject}`, 'success');
      updateMarkButton();
    } catch (err) {
      showAlert(markAlert, `❌ Failed: ${err.message}`, 'error');
      showToast('Failed to mark attendance. Try again.', 'error');
      updateMarkButton();
    }
  },

  prevMonth() {
    calendarMonth.month--;
    if (calendarMonth.month < 0) { calendarMonth.month = 11; calendarMonth.year--; }
    renderCalendar();
  },
  nextMonth() {
    calendarMonth.month++;
    if (calendarMonth.month > 11) { calendarMonth.month = 0; calendarMonth.year++; }
    renderCalendar();
  },

  toggleNotifications() {
    notifDropdown.classList.toggle('open');
    // Mark as read when opened
    if (notifDropdown.classList.contains('open') && notifUnread > 0) {
      this.markAllRead();
    }
  },
  async markAllRead() {
    // Simple approach: mark unread docs in Firestore
    const q = query(
      collection(db, 'notifications'),
      where('targetUid', '==', currentUser.uid),
      where('read', '==', false)
    );
    const snap = await getDocs(q);
    snap.forEach(d => updateDoc(d.ref, { read: true }).catch(() => {}));
  },

  async logout() {
    if (unsubAttendance) unsubAttendance();
    if (unsubSession)    unsubSession();
    if (unsubNotifs)     unsubNotifs();
    await signOut(auth);
    window.location.href = 'login.html';
  },

  openMenu() {
    document.getElementById('nav-menu').classList.add('open');
    document.getElementById('nav-overlay').classList.add('open');
    document.body.style.overflow = 'hidden';
  },
  closeMenu() {
    document.getElementById('nav-menu').classList.remove('open');
    document.getElementById('nav-overlay').classList.remove('open');
    document.body.style.overflow = '';
  }
};

// ── Utility ───────────────────────────────────────────────────
function todayString() { return new Date().toLocaleDateString('en-CA'); }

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
function showAlert(el, msg, type) {
  el.innerHTML = `<div class="alert alert-${type}">${msg}</div>`;
  setTimeout(() => { if (el) el.innerHTML = ''; }, 5000);
}
function clearEl(el) { el.innerHTML = ''; }
