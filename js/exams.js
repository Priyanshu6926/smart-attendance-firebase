// ============================================================
// js/exams.js  –  Exam Schedule Logic (Student + Admin)
// Live countdown to next exam, filter by type, admin CRUD
// ============================================================

import { auth, db } from '../firebase-config.js';
import { onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import {
  doc, getDoc, collection, query, orderBy,
  onSnapshot, addDoc, updateDoc, deleteDoc, Timestamp
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";
import { showToast } from './toast.js';

// ── State ─────────────────────────────────────────────────────
let currentUser  = null;
let currentRole  = null;
let allExams     = [];
let filterMode   = 'all';
let editingId    = null;
let countdownTimer = null;
let unsubExams   = null;

// ── DOM refs ──────────────────────────────────────────────────
const loader         = document.getElementById('global-loader');
const app            = document.getElementById('app');
const backLink       = document.getElementById('back-link');
const navUser        = document.getElementById('nav-user');
const adminBtnWrap   = document.getElementById('admin-btn-wrap');
const examsList      = document.getElementById('exams-list');
const countdownWrap  = document.getElementById('countdown-hero-wrap');
const modalOverlay   = document.getElementById('exam-modal');
const modalAlert     = document.getElementById('exam-modal-alert');
const saveBtn        = document.getElementById('exam-save-btn');

// ── Auth guard ────────────────────────────────────────────────
onAuthStateChanged(auth, async user => {
  if (!user) { window.location.href = 'login.html'; return; }
  const snap = await getDoc(doc(db, 'users', user.uid));
  if (!snap.exists()) { await signOut(auth); window.location.href = 'login.html'; return; }
  currentUser = { ...snap.data(), uid: user.uid };
  currentRole = currentUser.role;
  navUser.textContent = currentUser.name;
  backLink.href = currentRole === 'admin' ? 'admin.html' : 'student.html';
  if (currentRole === 'admin') adminBtnWrap.classList.remove('hidden');
  document.getElementById('e-date').value = new Date(Date.now() + 7*86400000).toLocaleDateString('en-CA');
  loader.classList.add('hidden');
  app.classList.remove('hidden');
  subscribeExams();
});

// ── Live listener ─────────────────────────────────────────────
function subscribeExams() {
  const q = query(collection(db, 'exams'), orderBy('date', 'asc'), orderBy('time','asc'));
  unsubExams = onSnapshot(q, snap => {
    allExams = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderAll();
  }, () => {
    onSnapshot(collection(db, 'exams'), snap => {
      allExams = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        .sort((a,b) => (a.date||'').localeCompare(b.date||'') || (a.time||'').localeCompare(b.time||''));
      renderAll();
    });
  });
}

function renderAll() {
  startCountdown();
  renderExams();
}

// ── Countdown Hero ────────────────────────────────────────────
function startCountdown() {
  if (countdownTimer) clearInterval(countdownTimer);

  const today = new Date(); today.setHours(0,0,0,0);
  const next  = allExams.find(e => {
    const d = new Date(e.date + 'T00:00:00');
    return d >= today;
  });

  if (!next) {
    countdownWrap.innerHTML = `
      <div class="card" style="text-align:center;padding:2rem;margin-bottom:1.5rem;">
        <div style="font-size:2rem;margin-bottom:.5rem;">🎉</div>
        <div style="font-weight:700;">No upcoming exams!</div>
        <p class="text-muted text-sm mt-1">${currentRole==='admin'?'Click "+ Schedule Exam" to add one.':'Relax, you\'re done!'}</p>
      </div>`;
    return;
  }

  const tick = () => {
    const examDT = new Date(`${next.date}T${next.time||'00:00'}:00`);
    const diff   = examDT - Date.now();
    if (diff <= 0) {
      countdownWrap.innerHTML = `
        <div class="countdown-hero">
          <div class="countdown-label">Next Exam</div>
          <div class="countdown-subject">${escHtml(next.subject)}</div>
          <div class="countdown-type">${next.examType} · <span style="color:var(--danger);">Happening NOW</span></div>
        </div>`;
      return;
    }
    const days  = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    const mins  = Math.floor((diff % 3600000)  / 60000);
    const secs  = Math.floor((diff % 60000)    / 1000);
    countdownWrap.innerHTML = `
      <div class="countdown-hero">
        <div class="countdown-label">⏳ Next Exam in</div>
        <div class="countdown-subject">${escHtml(next.subject)}</div>
        <div class="countdown-type">
          ${next.examType} · ${formatDate(next.date)}
          ${next.time ? `at ${fmt12(next.time)}` : ''}
          ${next.room ? `· 📍 ${escHtml(next.room)}` : ''}
        </div>
        <div class="countdown-digits">
          <div class="cd-unit"><span class="cd-num">${String(days).padStart(2,'0')}</span><span class="cd-label">Days</span></div>
          <div class="cd-unit"><span class="cd-num">${String(hours).padStart(2,'0')}</span><span class="cd-label">Hours</span></div>
          <div class="cd-unit"><span class="cd-num">${String(mins).padStart(2,'0')}</span><span class="cd-label">Mins</span></div>
          <div class="cd-unit"><span class="cd-num">${String(secs).padStart(2,'0')}</span><span class="cd-label">Secs</span></div>
        </div>
        ${next.notes ? `<p style="margin-top:1rem;font-size:.8rem;color:var(--text-muted);">📌 ${escHtml(next.notes)}</p>` : ''}
      </div>`;
  };
  tick();
  countdownTimer = setInterval(tick, 1000);
}

// ── Exams list ────────────────────────────────────────────────
function renderExams() {
  const today = new Date(); today.setHours(0,0,0,0);

  const filtered = allExams.filter(e => {
    if (filterMode === 'upcoming') return new Date(e.date+'T00:00:00') >= today;
    if (filterMode === 'all')      return true;
    return e.examType === filterMode;
  });

  if (filtered.length === 0) {
    examsList.innerHTML = `<div class="card" style="text-align:center;padding:3rem;">
      <div style="font-size:2rem;margin-bottom:.75rem;">📭</div>
      <div style="font-weight:700;">No exams found</div>
    </div>`;
    return;
  }

  examsList.innerHTML = filtered.map(e => {
    const examDate = new Date(e.date + 'T00:00:00');
    const isToday  = examDate.getTime() === today.getTime();
    const isPast   = examDate < today;
    const daysLeft = Math.ceil((examDate - today) / 86400000);

    const day   = examDate.getDate();
    const month = examDate.toLocaleDateString('en-IN', { month: 'short' });

    let badgeCls, badgeLabel;
    if (isPast)        { badgeCls = 'badge-past';      badgeLabel = '✅ Done'; }
    else if (isToday)  { badgeCls = 'badge-today';     badgeLabel = '⚠️ TODAY'; }
    else if (daysLeft <= 3) { badgeCls = 'badge-days-soon'; badgeLabel = `⏰ ${daysLeft} day${daysLeft!==1?'s':''} left`; }
    else               { badgeCls = 'badge-days-many'; badgeLabel = `📅 ${daysLeft} days`; }

    return `
      <div class="exam-card ${isPast?'is-past':''} ${isToday?'is-today':''}">
        <div class="exam-date-block">
          <div class="exam-date-day">${day}</div>
          <div class="exam-date-month">${month}</div>
        </div>
        <div class="exam-body">
          <div class="exam-subject">${escHtml(e.subject)}</div>
          <div class="exam-meta">
            <span class="badge badge-primary" style="font-size:.68rem;">${e.examType}</span>
            ${e.time     ? `⏰ ${fmt12(e.time)}`    : ''}
            ${e.duration ? `· ⏱ ${e.duration}`     : ''}
            ${e.room     ? `· 📍 ${escHtml(e.room)}`    : ''}
            ${e.maxMarks ? `· 📋 ${e.maxMarks} marks`    : ''}
          </div>
          ${e.notes ? `<p class="text-muted text-xs mt-1">📌 ${escHtml(e.notes)}</p>` : ''}
        </div>
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:.4rem;flex-shrink:0;">
          <span class="exam-countdown-badge ${badgeCls}">${badgeLabel}</span>
          ${currentRole === 'admin' ? `
            <div style="display:flex;gap:.3rem;">
              <button class="action-btn action-btn-edit"   onclick="window.examApp.openModal('${e.id}')">✏️</button>
              <button class="action-btn action-btn-delete" onclick="window.examApp.deleteExam('${e.id}')">🗑️</button>
            </div>` : ''}
        </div>
      </div>`;
  }).join('');
}

// ── Modal ─────────────────────────────────────────────────────
function openModal(id = null) {
  editingId = id;
  const e = id ? allExams.find(x => x.id === id) : null;
  document.getElementById('exam-modal-title').textContent = id ? '✏️ Edit Exam' : '📝 Schedule Exam';
  document.getElementById('e-subject').value  = e?.subject  || '';
  document.getElementById('e-type').value     = e?.examType || 'Mid-Term';
  document.getElementById('e-date').value     = e?.date     || new Date(Date.now()+7*86400000).toLocaleDateString('en-CA');
  document.getElementById('e-time').value     = e?.time     || '10:00';
  document.getElementById('e-duration').value = e?.duration || '1.5 hours';
  document.getElementById('e-room').value     = e?.room     || '';
  document.getElementById('e-marks').value    = e?.maxMarks || '';
  document.getElementById('e-notes').value    = e?.notes    || '';
  saveBtn.textContent  = id ? 'Update' : 'Schedule';
  modalAlert.innerHTML = '';
  modalOverlay.classList.remove('hidden');
}
function closeModal() { modalOverlay.classList.add('hidden'); editingId = null; }

async function saveExam() {
  const subject  = document.getElementById('e-subject').value.trim();
  const examType = document.getElementById('e-type').value;
  const date     = document.getElementById('e-date').value;
  const time     = document.getElementById('e-time').value;
  const duration = document.getElementById('e-duration').value;
  const room     = document.getElementById('e-room').value.trim();
  const maxMarks = parseInt(document.getElementById('e-marks').value) || null;
  const notes    = document.getElementById('e-notes').value.trim();

  if (!subject) { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ Subject required.</div>'; return; }
  if (!date)    { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ Date required.</div>'; return; }

  saveBtn.disabled = true; saveBtn.innerHTML = '<span class="loader"></span>';

  const data = { subject, examType, date, time, duration, room, notes,
    ...(maxMarks ? { maxMarks } : {}),
    updatedAt: Timestamp.now(), updatedBy: currentUser.uid };

  try {
    if (editingId) {
      await updateDoc(doc(db, 'exams', editingId), data);
      showToast('Exam updated.', 'success');
    } else {
      await addDoc(collection(db, 'exams'), { ...data, createdAt: Timestamp.now(), createdBy: currentUser.uid });
      showToast('Exam scheduled!', 'success');
    }
    closeModal();
  } catch (err) {
    modalAlert.innerHTML = `<div class="alert alert-error">❌ ${err.message}</div>`;
  } finally {
    saveBtn.disabled = false; saveBtn.textContent = editingId ? 'Update' : 'Schedule';
  }
}

async function deleteExam(id) {
  const e = allExams.find(x => x.id === id);
  if (!confirm(`Delete "${e?.subject}" exam on ${formatDate(e?.date)}?`)) return;
  try { await deleteDoc(doc(db, 'exams', id)); showToast('Exam deleted.', 'success'); }
  catch (err) { showToast(`Error: ${err.message}`, 'error'); }
}

// ── Public API ────────────────────────────────────────────────
window.examApp = {
  setFilter(f) {
    filterMode = f;
    document.querySelectorAll('.filter-pill').forEach(p => p.classList.toggle('active', p.dataset.et === f));
    renderExams();
  },
  openModal, closeModal, saveExam, deleteExam,
  async logout() {
    if (countdownTimer) clearInterval(countdownTimer);
    if (unsubExams) unsubExams();
    await signOut(auth); window.location.href = 'login.html';
  }
};

// ── Utility ───────────────────────────────────────────────────
function formatDate(s) {
  if (!s) return '—';
  return new Date(s+'T00:00:00').toLocaleDateString('en-IN', { weekday:'short', day:'numeric', month:'short', year:'numeric' });
}
function fmt12(t) {
  if (!t) return '';
  const [h,m] = t.split(':').map(Number);
  return `${((h%12)||12)}:${String(m).padStart(2,'0')} ${h>=12?'PM':'AM'}`;
}
function escHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
