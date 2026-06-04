// ============================================================
// js/events.js  –  Event Management Logic (Admin + Student)
// Admin: create/edit/delete events, view registrations
// Student: browse, register/unregister for events
// ============================================================

import { auth, db } from '../firebase-config.js';
import { onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import {
  doc, getDoc, collection, query, where, orderBy,
  onSnapshot, addDoc, updateDoc, deleteDoc, getDocs, setDoc, deleteDoc as del, Timestamp
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";
import { showToast } from './toast.js';

// ── State ─────────────────────────────────────────────────────
let currentUser = null;
let currentRole = null;
let allEvents   = [];
let myRegs      = new Set();   // set of eventIds the current student registered for
let filterMode  = 'all';
let editingId   = null;
let unsubEvents = null;

const TYPE_ICONS  = { hackathon:'💻', fest:'🎉', seminar:'🎤', workshop:'🛠️', sports:'🏅', other:'📌' };
const TYPE_LABELS = { hackathon:'Hackathon', fest:'Fest / Cultural', seminar:'Seminar', workshop:'Workshop', sports:'Sports', other:'Other' };

// ── DOM refs ──────────────────────────────────────────────────
const loader       = document.getElementById('global-loader');
const app          = document.getElementById('app');
const backLink     = document.getElementById('back-link');
const navUser      = document.getElementById('nav-user');
const adminBtnWrap = document.getElementById('admin-btn-wrap');
const eventsGrid   = document.getElementById('events-grid');
const eventsCount  = document.getElementById('events-count');
const modalOverlay = document.getElementById('event-modal');
const modalAlert   = document.getElementById('event-modal-alert');
const saveBtn      = document.getElementById('event-save-btn');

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

  // Set default dates
  document.getElementById('ev-date').value     = new Date(Date.now()+7*86400000).toLocaleDateString('en-CA');
  document.getElementById('ev-deadline').value = new Date(Date.now()+5*86400000).toLocaleDateString('en-CA');

  if (currentRole === 'student') await loadMyRegistrations();

  loader.classList.add('hidden');
  app.classList.remove('hidden');
  subscribeEvents();
});

async function loadMyRegistrations() {
  const q    = query(collection(db, 'eventRegistrations'), where('userId','==', currentUser.uid));
  const snap = await getDocs(q);
  snap.forEach(d => myRegs.add(d.data().eventId));
}

// ── Live listener ─────────────────────────────────────────────
function subscribeEvents() {
  const q = query(collection(db, 'events'), orderBy('date','asc'));
  unsubEvents = onSnapshot(q, snap => {
    allEvents = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderEvents();
  }, () => {
    onSnapshot(collection(db, 'events'), snap => {
      allEvents = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        .sort((a,b) => (a.date||'').localeCompare(b.date||''));
      renderEvents();
    });
  });
}

// ── Filter ────────────────────────────────────────────────────
function setFilter(mode) {
  filterMode = mode;
  document.querySelectorAll('.cat-tab').forEach(t => t.classList.toggle('active', t.dataset.cat === mode));
  renderEvents();
}

// ── Render events grid ────────────────────────────────────────
function renderEvents() {
  const today = new Date(); today.setHours(0,0,0,0);

  const filtered = allEvents.filter(e => {
    if (filterMode === 'upcoming') return new Date(e.date+'T00:00:00') >= today;
    if (filterMode === 'all')      return true;
    return e.eventType === filterMode;
  });

  eventsCount.textContent = `${filtered.length} event${filtered.length!==1?'s':''}`;

  if (filtered.length === 0) {
    eventsGrid.innerHTML = `<div class="card" style="text-align:center;padding:3rem;grid-column:1/-1;">
      <div style="font-size:2rem;margin-bottom:.75rem;">🎪</div>
      <div style="font-weight:700;">No events found</div>
      <p class="text-muted text-sm mt-1">${currentRole==='admin'?'Create the first event!':'No events scheduled yet.'}</p>
    </div>`;
    return;
  }

  eventsGrid.innerHTML = filtered.map(e => {
    const type     = e.eventType || 'other';
    const icon     = TYPE_ICONS[type]  || '📌';
    const label    = TYPE_LABELS[type] || 'Other';
    const eDate    = new Date(e.date+'T00:00:00');
    const isPast   = eDate < today;
    const daysLeft = Math.ceil((eDate - today)/86400000);
    const isReg    = myRegs.has(e.id);
    const isFull   = e.maxParticipants > 0 && (e.registrationCount||0) >= e.maxParticipants;
    const deadlinePassed = e.deadline && new Date(e.deadline+'T00:00:00') < today;

    const canRegister = !isPast && !isFull && !deadlinePassed;

    return `
      <div class="event-card">
        <div class="event-type-strip strip-${type}"></div>
        <div class="event-card-body">
          <div class="event-card-header">
            <div class="event-title">${escHtml(e.title)}</div>
            <span class="badge badge-${type}" style="font-size:.68rem;flex-shrink:0;">${icon} ${label}</span>
          </div>
          ${e.description ? `<div class="event-desc">${escHtml(e.description.slice(0,120))}${e.description.length>120?'…':''}</div>` : ''}
          <div class="event-meta">
            <span>📅 ${formatDate(e.date)}</span>
            ${e.time   ? `<span>🕐 ${fmt12(e.time)}</span>` : ''}
            ${e.venue  ? `<span>📍 ${escHtml(e.venue)}</span>` : ''}
            ${e.deadline ? `<span>📋 Deadline: ${formatDate(e.deadline)}</span>` : ''}
          </div>
          <div style="display:flex;align-items:center;gap:.75rem;flex-wrap:wrap;">
            ${isPast        ? '<span class="badge badge-danger" style="font-size:.7rem;">Event Ended</span>' : ''}
            ${isFull        ? '<span class="badge badge-warning" style="font-size:.7rem;">Seats Full</span>' : ''}
            ${deadlinePassed && !isPast ? '<span class="badge badge-warning" style="font-size:.7rem;">Registration Closed</span>' : ''}
            ${!isPast && daysLeft <= 3 && daysLeft >= 0 ? `<span class="badge badge-primary" style="font-size:.7rem;">📆 ${daysLeft===0?'Today':daysLeft+' days left'}</span>` : ''}
          </div>
        </div>
        <div class="event-card-footer">
          <div class="reg-count-badge">
            👥 ${e.registrationCount||0} registered
            ${e.maxParticipants > 0 ? ` / ${e.maxParticipants} max` : ''}
          </div>
          <div style="display:flex;gap:.5rem;align-items:center;flex-wrap:wrap;">
            ${currentRole === 'student' && isReg
              ? `<span class="registered-pill">✅ Registered</span>
                 ${canRegister ? `<button class="btn btn-outline btn-sm" onclick="window.evtApp.unregister('${e.id}')">✕ Cancel</button>` : ''}`
              : ''}
            ${currentRole === 'student' && !isReg && canRegister
              ? `<button class="btn btn-primary btn-sm" onclick="window.evtApp.register('${e.id}')">🎟 Register</button>`
              : ''}
            ${currentRole === 'admin' ? `
              <button class="btn btn-outline btn-sm" onclick="window.evtApp.viewRegistrations('${e.id}')">👥 ${e.registrationCount||0}</button>
              <button class="action-btn action-btn-edit"   onclick="window.evtApp.openModal('${e.id}')">✏️</button>
              <button class="action-btn action-btn-delete" onclick="window.evtApp.deleteEvent('${e.id}')">🗑️</button>` : ''}
          </div>
        </div>
      </div>`;
  }).join('');
}

// ── Register / Unregister ─────────────────────────────────────
async function register(eventId) {
  if (myRegs.has(eventId)) { showToast('Already registered!', 'warning'); return; }
  const event = allEvents.find(e => e.id === eventId);
  try {
    await setDoc(doc(db, 'eventRegistrations', `${currentUser.uid}_${eventId}`), {
      eventId, userId: currentUser.uid,
      userName:  currentUser.name,
      userEmail: currentUser.email,
      registeredAt: Timestamp.now()
    });
    await updateDoc(doc(db, 'events', eventId), {
      registrationCount: (event.registrationCount||0) + 1
    });
    myRegs.add(eventId);
    renderEvents();
    showToast(`Registered for "${event.title}"! 🎟️`, 'success');
  } catch (err) { showToast(`Error: ${err.message}`, 'error'); }
}

async function unregister(eventId) {
  const event = allEvents.find(e => e.id === eventId);
  if (!confirm(`Cancel registration for "${event?.title}"?`)) return;
  try {
    await del(doc(db, 'eventRegistrations', `${currentUser.uid}_${eventId}`));
    await updateDoc(doc(db, 'events', eventId), {
      registrationCount: Math.max(0, (event.registrationCount||1) - 1)
    });
    myRegs.delete(eventId);
    renderEvents();
    showToast('Registration cancelled.', 'success');
  } catch (err) { showToast(`Error: ${err.message}`, 'error'); }
}

// ── View Registrations (Admin) ─────────────────────────────────
async function viewRegistrations(eventId) {
  const event = allEvents.find(e => e.id === eventId);
  document.getElementById('regs-modal-title').textContent = `👥 Registrations — ${event?.title}`;
  const q    = query(collection(db, 'eventRegistrations'), where('eventId','==', eventId));
  const snap = await getDocs(q);
  const regs = snap.docs.map(d => d.data()).sort((a,b) => (a.userName||'').localeCompare(b.userName||''));
  const body = document.getElementById('regs-modal-body');
  body.innerHTML = regs.length === 0
    ? '<p class="text-muted text-center" style="padding:2rem;">No registrations yet.</p>'
    : `<div class="mb-2"><span class="badge badge-success">${regs.length} registered</span></div>` +
      regs.map((r,i) => `
        <div class="reg-item">
          <span class="text-muted text-sm">${i+1}</span>
          <div style="flex:1;">
            <div style="font-weight:600;font-size:.875rem;">${escHtml(r.userName||'—')}</div>
            <div class="text-muted text-xs">${escHtml(r.userEmail||'—')}</div>
          </div>
          <div class="text-muted text-xs">${formatDate(r.registeredAt?.toDate?.())}</div>
        </div>`).join('');
  document.getElementById('regs-modal').classList.remove('hidden');
}
function closeRegsModal() { document.getElementById('regs-modal').classList.add('hidden'); }

// ── Modal ─────────────────────────────────────────────────────
function openModal(id = null) {
  editingId = id;
  const e = id ? allEvents.find(x => x.id === id) : null;
  document.getElementById('event-modal-title').textContent = id ? '✏️ Edit Event' : '🎪 Create Event';
  document.getElementById('ev-title').value    = e?.title          || '';
  document.getElementById('ev-type').value     = e?.eventType      || 'hackathon';
  document.getElementById('ev-date').value     = e?.date           || new Date(Date.now()+7*86400000).toLocaleDateString('en-CA');
  document.getElementById('ev-time').value     = e?.time           || '10:00';
  document.getElementById('ev-venue').value    = e?.venue          || '';
  document.getElementById('ev-desc').value     = e?.description    || '';
  document.getElementById('ev-max').value      = e?.maxParticipants|| 0;
  document.getElementById('ev-deadline').value = e?.deadline       || new Date(Date.now()+5*86400000).toLocaleDateString('en-CA');
  saveBtn.textContent = id ? 'Update' : 'Create Event';
  modalAlert.innerHTML = '';
  modalOverlay.classList.remove('hidden');
}
function closeModal() { modalOverlay.classList.add('hidden'); editingId = null; }

async function saveEvent() {
  const title   = document.getElementById('ev-title').value.trim();
  const type    = document.getElementById('ev-type').value;
  const date    = document.getElementById('ev-date').value;
  const time    = document.getElementById('ev-time').value;
  const venue   = document.getElementById('ev-venue').value.trim();
  const desc    = document.getElementById('ev-desc').value.trim();
  const maxP    = parseInt(document.getElementById('ev-max').value) || 0;
  const deadline= document.getElementById('ev-deadline').value;

  if (!title) { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ Title required.</div>'; return; }
  if (!date)  { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ Date required.</div>'; return; }

  saveBtn.disabled = true; saveBtn.innerHTML = '<span class="loader"></span>';

  const data = { title, eventType:type, date, time, venue, description:desc,
    maxParticipants:maxP, deadline,
    updatedAt: Timestamp.now(), updatedBy: currentUser.uid };

  try {
    if (editingId) {
      await updateDoc(doc(db, 'events', editingId), data);
      showToast('Event updated.', 'success');
    } else {
      await addDoc(collection(db, 'events'), { ...data, createdAt: Timestamp.now(),
        createdBy: currentUser.uid, registrationCount: 0 });
      showToast('Event created!', 'success');
    }
    closeModal();
  } catch (err) {
    modalAlert.innerHTML = `<div class="alert alert-error">❌ ${err.message}</div>`;
  } finally {
    saveBtn.disabled = false; saveBtn.textContent = editingId ? 'Update' : 'Create Event';
  }
}

async function deleteEvent(id) {
  const e = allEvents.find(x => x.id === id);
  if (!confirm(`Delete event "${e?.title}"?`)) return;
  try { await deleteDoc(doc(db, 'events', id)); showToast('Event deleted.', 'success'); }
  catch (err) { showToast(`Error: ${err.message}`, 'error'); }
}

// ── Public API ────────────────────────────────────────────────
window.evtApp = {
  setFilter, register, unregister,
  openModal, closeModal, saveEvent, deleteEvent,
  viewRegistrations, closeRegsModal,
  async logout() { if (unsubEvents) unsubEvents(); await signOut(auth); window.location.href = 'login.html'; }
};

// ── Utility ───────────────────────────────────────────────────
function formatDate(val) {
  if (!val) return '—';
  const d = val instanceof Date ? val : new Date((typeof val==='string'?val+'T00:00:00':val));
  return d.toLocaleDateString('en-IN', { weekday:'short', day:'numeric', month:'short', year:'numeric' });
}
function fmt12(t) {
  if (!t) return '';
  const [h,m] = t.split(':').map(Number);
  return `${((h%12)||12)}:${String(m).padStart(2,'0')} ${h>=12?'PM':'AM'}`;
}
function escHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
