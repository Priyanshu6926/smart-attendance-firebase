// ============================================================
// js/timetable.js  –  Weekly Timetable Logic
// Admin: add/edit/delete slots  |  Student: view + today highlight
// ============================================================

import { auth, db } from '../firebase-config.js';
import { onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import {
  doc, getDoc, collection, query, orderBy,
  onSnapshot, addDoc, updateDoc, deleteDoc, Timestamp
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";
import { showToast } from './toast.js';

// ── Constants ─────────────────────────────────────────────────
const DAYS = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const DAY_SHORT = { Monday:'Mon',Tuesday:'Tue',Wednesday:'Wed',Thursday:'Thu',Friday:'Fri',Saturday:'Sat' };
// Color pool for subjects (hashed consistently)
const COLORS = ['#4f46e5','#06b6d4','#10b981','#f59e0b','#ef4444','#8b5cf6','#ec4899','#14b8a6'];

// ── State ─────────────────────────────────────────────────────
let currentUser  = null;
let currentRole  = null;
let allSlots     = [];
let editingId    = null;
let selectedDay  = null;
let viewMode     = 'day';   // 'day' | 'week'
let subjectColorMap = {};
let colorIdx        = 0;
let unsubSlots      = null;

// ── DOM refs ──────────────────────────────────────────────────
const loader       = document.getElementById('global-loader');
const app          = document.getElementById('app');
const backLink     = document.getElementById('back-link');
const navUser      = document.getElementById('nav-user');
const adminBtnWrap = document.getElementById('admin-btn-wrap');
const todayInfo    = document.getElementById('today-info');
const modalOverlay = document.getElementById('slot-modal');
const modalAlert   = document.getElementById('slot-modal-alert');
const saveBtn      = document.getElementById('slot-save-btn');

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

  // Set today
  const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  selectedDay = DAYS.includes(todayName) ? todayName : 'Monday';
  todayInfo.textContent = `Today is ${new Date().toLocaleDateString('en-IN', { weekday:'long', month:'long', day:'numeric' })}`;

  loader.classList.add('hidden');
  app.classList.remove('hidden');
  subscribeSlots();
});

// ── Live listener ─────────────────────────────────────────────
function subscribeSlots() {
  const q = query(collection(db, 'timetable'), orderBy('day'), orderBy('startTime'));
  unsubSlots = onSnapshot(q, snap => {
    allSlots = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    // Build subject→color map
    allSlots.forEach(s => {
      if (!subjectColorMap[s.subject]) {
        subjectColorMap[s.subject] = COLORS[colorIdx++ % COLORS.length];
      }
    });
    renderDayTabs();
    renderContent();
  }, () => {
    // Fallback without ordering if index not ready
    onSnapshot(collection(db, 'timetable'), snap => {
      allSlots = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.startTime.localeCompare(b.startTime));
      allSlots.forEach(s => {
        if (!subjectColorMap[s.subject]) subjectColorMap[s.subject] = COLORS[colorIdx++ % COLORS.length];
      });
      renderDayTabs(); renderContent();
    });
  });
}

// ── Day Tabs ──────────────────────────────────────────────────
function renderDayTabs() {
  const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  const container = document.getElementById('day-tabs');
  container.innerHTML = DAYS.map(day => {
    const count   = allSlots.filter(s => s.day === day).length;
    const isToday = day === todayName;
    const isActive= day === selectedDay;
    return `
      <button class="day-tab ${isActive?'active':''} ${isToday?'today-tab':''}"
        onclick="window.ttApp.selectDay('${day}')">
        ${DAY_SHORT[day]}${isToday ? ' 📍' : ''}
        ${count > 0 ? `<span style="font-size:.65rem;opacity:.7;margin-left:.25rem;">(${count})</span>` : ''}
      </button>`;
  }).join('');
}

// ── Main content ──────────────────────────────────────────────
function renderContent() {
  viewMode === 'week' ? renderWeek() : renderDay(selectedDay);
}

function renderDay(day) {
  const slots    = allSlots.filter(s => s.day === day).sort((a,b) => a.startTime.localeCompare(b.startTime));
  const todayName= new Date().toLocaleDateString('en-US', { weekday:'long' });
  const isToday  = day === todayName;
  const now      = new Date();
  const nowMins  = now.getHours() * 60 + now.getMinutes();

  const container = document.getElementById('tt-content');

  if (slots.length === 0) {
    container.innerHTML = `
      <div class="card" style="text-align:center;padding:3rem;">
        <div style="font-size:2.5rem;margin-bottom:1rem;">🎉</div>
        <div style="font-weight:700;font-size:1rem;">No classes on ${day}!</div>
        <p class="text-muted text-sm mt-1">${currentRole==='admin' ? 'Click "+ Add Slot" to add classes.' : 'Enjoy your free day.'}</p>
      </div>`;
    return;
  }

  const rows = slots.map(s => {
    const color    = subjectColorMap[s.subject] || COLORS[0];
    const startM   = timeToMins(s.startTime);
    const endM     = timeToMins(s.endTime);
    const isNow    = isToday && nowMins >= startM && nowMins < endM;
    const isPast   = isToday && nowMins >= endM;
    return `
      <div class="tt-slot" style="${isPast ? 'opacity:.5;' : ''}">
        <div class="tt-time">
          ${fmt12(s.startTime)}<br/>
          <span style="color:var(--text-dim);">${fmt12(s.endTime)}</span>
        </div>
        <div class="tt-bar" style="background:${color};"></div>
        <div class="tt-content">
          <div class="tt-subject">
            ${escHtml(s.subject)}
            ${isNow ? '<span class="tt-now-badge"><span class="realtime-dot"></span>LIVE NOW</span>' : ''}
          </div>
          <div class="tt-meta">
            ${s.room ? `📍 ${escHtml(s.room)}` : ''}
            ${s.faculty ? ` &nbsp;·&nbsp; 👨‍🏫 ${escHtml(s.faculty)}` : ''}
            &nbsp;·&nbsp; ⏱ ${duration(s.startTime, s.endTime)}
          </div>
        </div>
        ${currentRole === 'admin' ? `
          <div style="display:flex;gap:.4rem;align-items:center;flex-shrink:0;">
            <button class="action-btn action-btn-edit"   onclick="window.ttApp.openModal('${s.id}')">✏️</button>
            <button class="action-btn action-btn-delete" onclick="window.ttApp.deleteSlot('${s.id}')">🗑️</button>
          </div>` : ''}
      </div>`;
  }).join('');

  container.innerHTML = `
    <div class="card">
      <div class="tt-day-header ${isToday?'is-today':''}">
        ${day} ${isToday ? '<span class="today-pill">Today</span>' : ''}
        <span class="text-dim text-xs" style="margin-left:auto;">${slots.length} class${slots.length!==1?'es':''}</span>
      </div>
      ${rows}
    </div>`;
}

function renderWeek() {
  const todayName= new Date().toLocaleDateString('en-US', { weekday:'long' });
  const container= document.getElementById('tt-content');
  container.innerHTML = DAYS.map(day => {
    const slots = allSlots.filter(s => s.day === day).sort((a,b) => a.startTime.localeCompare(b.startTime));
    if (slots.length === 0) return `
      <div class="card mb-2" style="padding:1rem 1.5rem;">
        <div class="tt-day-header ${day===todayName?'is-today':''}">${day} ${day===todayName?'<span class="today-pill">Today</span>':''}</div>
        <p class="text-muted text-sm">No classes</p>
      </div>`;
    return `
      <div class="card mb-2">
        <div class="tt-day-header ${day===todayName?'is-today':''}" style="padding-top:.75rem;">
          ${day} ${day===todayName?'<span class="today-pill">Today</span>':''}
          <span class="text-dim text-xs" style="margin-left:auto;">${slots.length} class${slots.length!==1?'es':''}</span>
        </div>
        ${slots.map(s => {
          const color = subjectColorMap[s.subject] || COLORS[0];
          return `
            <div class="tt-slot">
              <div class="tt-time">${fmt12(s.startTime)}</div>
              <div class="tt-bar" style="background:${color};"></div>
              <div class="tt-content">
                <div class="tt-subject">${escHtml(s.subject)}</div>
                <div class="tt-meta">${s.room ? `📍 ${escHtml(s.room)}` : ''} ${s.faculty ? `· 👨‍🏫 ${escHtml(s.faculty)}` : ''}</div>
              </div>
              ${currentRole==='admin' ? `
                <div style="display:flex;gap:.4rem;flex-shrink:0;">
                  <button class="action-btn action-btn-edit"   onclick="window.ttApp.openModal('${s.id}')">✏️</button>
                  <button class="action-btn action-btn-delete" onclick="window.ttApp.deleteSlot('${s.id}')">🗑️</button>
                </div>` : ''}
            </div>`;
        }).join('')}
      </div>`;
  }).join('');
}

// ── Modal ─────────────────────────────────────────────────────
function openModal(id = null) {
  editingId = id;
  const slot = id ? allSlots.find(s => s.id === id) : null;
  document.getElementById('slot-modal-title').textContent = id ? '✏️ Edit Class Slot' : '➕ Add Class Slot';
  document.getElementById('s-day').value     = slot?.day     || selectedDay;
  document.getElementById('s-start').value   = slot?.startTime || '09:00';
  document.getElementById('s-end').value     = slot?.endTime   || '10:00';
  document.getElementById('s-subject').value = slot?.subject   || '';
  document.getElementById('s-room').value    = slot?.room      || '';
  document.getElementById('s-faculty').value = slot?.faculty   || '';
  saveBtn.textContent = id ? 'Update' : 'Save';
  modalAlert.innerHTML = '';
  modalOverlay.classList.remove('hidden');
}
function closeModal() { modalOverlay.classList.add('hidden'); editingId = null; }

async function saveSlot() {
  const day     = document.getElementById('s-day').value;
  const start   = document.getElementById('s-start').value;
  const end     = document.getElementById('s-end').value;
  const subject = document.getElementById('s-subject').value.trim();
  const room    = document.getElementById('s-room').value.trim();
  const faculty = document.getElementById('s-faculty').value.trim();

  if (!subject) { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ Subject is required.</div>'; return; }
  if (!start || !end || start >= end) { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ Start time must be before end time.</div>'; return; }

  saveBtn.disabled = true; saveBtn.innerHTML = '<span class="loader"></span>';

  const data = { day, startTime: start, endTime: end, subject, room, faculty,
    updatedAt: Timestamp.now(), updatedBy: currentUser.uid };

  try {
    if (editingId) {
      await updateDoc(doc(db, 'timetable', editingId), data);
      showToast('Class slot updated.', 'success');
    } else {
      await addDoc(collection(db, 'timetable'), { ...data, createdAt: Timestamp.now(), createdBy: currentUser.uid });
      showToast('Class slot added.', 'success');
    }
    closeModal();
  } catch (err) {
    modalAlert.innerHTML = `<div class="alert alert-error">❌ ${err.message}</div>`;
  } finally {
    saveBtn.disabled = false; saveBtn.textContent = editingId ? 'Update' : 'Save';
  }
}

async function deleteSlot(id) {
  const s = allSlots.find(x => x.id === id);
  if (!confirm(`Delete "${s?.subject}" on ${s?.day} at ${fmt12(s?.startTime)}?`)) return;
  try { await deleteDoc(doc(db, 'timetable', id)); showToast('Slot deleted.', 'success'); }
  catch (err) { showToast(`Delete failed: ${err.message}`, 'error'); }
}

// ── Public API ────────────────────────────────────────────────
window.ttApp = {
  selectDay(day) { selectedDay = day; renderDayTabs(); renderContent(); },
  setView(v) {
    viewMode = v;
    document.getElementById('view-day') .classList.toggle('active', v === 'day');
    document.getElementById('view-week').classList.toggle('active', v === 'week');
    renderContent();
  },
  openModal, closeModal, saveSlot, deleteSlot,
  async logout() { if (unsubSlots) unsubSlots(); await signOut(auth); window.location.href = 'login.html'; }
};

// ── Utility ───────────────────────────────────────────────────
function timeToMins(t) { const [h,m] = t.split(':').map(Number); return h*60+m; }
function fmt12(t) {
  if (!t) return '—';
  const [h,m] = t.split(':').map(Number);
  const ampm  = h >= 12 ? 'PM' : 'AM';
  return `${((h%12)||12)}:${String(m).padStart(2,'0')} ${ampm}`;
}
function duration(start, end) {
  const diff = timeToMins(end) - timeToMins(start);
  return diff >= 60 ? `${Math.floor(diff/60)}h ${diff%60?diff%60+'m':''}`.trim() : `${diff}m`;
}
function escHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
