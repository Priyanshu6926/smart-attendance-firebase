// ============================================================
// js/announcements.js  –  Notice Board Logic (Admin + Student)
//
// Features:
//   Admin  → post/edit/delete, pin, view read receipts
//   Student → real-time feed, mark as read, unread dot, filter
//   Collections: announcements, announcementReads
// ============================================================

import { auth, db } from '../firebase-config.js';
import { onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import {
  doc, getDoc, collection, query, where, orderBy,
  onSnapshot, addDoc, updateDoc, deleteDoc, getDocs,
  setDoc, Timestamp
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";
import { showToast } from './toast.js';

// ── Constants ─────────────────────────────────────────────────
const PRI_CONFIG = {
  urgent:    { icon: '🚨', label: 'Urgent',    cls: 'ann-urgent',    badge: 'pri-urgent' },
  important: { icon: '⚠️', label: 'Important', cls: 'ann-important', badge: 'pri-important' },
  info:      { icon: 'ℹ️', label: 'Info',       cls: 'ann-info',      badge: 'pri-info' },
  general:   { icon: '✅', label: 'General',   cls: 'ann-general',   badge: 'pri-general' },
};
const PRI_ORDER = { urgent: 0, important: 1, info: 2, general: 3 };

// ── State ─────────────────────────────────────────────────────
let currentUser  = null;
let currentRole  = null;
let allAnn       = [];
let myReads      = new Set();   // set of annIds the current user has read
let allStudents  = {};
let filterMode   = 'all';
let editingId    = null;
let unsubAnn     = null;

// ── DOM refs ──────────────────────────────────────────────────
const loader       = document.getElementById('global-loader');
const app          = document.getElementById('app');
const backLink     = document.getElementById('back-link');
const navUser      = document.getElementById('nav-user');
const adminBtnWrap = document.getElementById('admin-btn-wrap');
const annFeed      = document.getElementById('ann-feed');
const annStatsRow  = document.getElementById('ann-stats-row');
const pinnedSec    = document.getElementById('pinned-section');
const modalOverlay = document.getElementById('ann-modal');
const modalAlert   = document.getElementById('ann-modal-alert');
const saveBtn      = document.getElementById('ann-save-btn');

// ── Auth guard ────────────────────────────────────────────────
onAuthStateChanged(auth, async user => {
  if (!user) { window.location.href = 'login.html'; return; }
  const snap = await getDoc(doc(db, 'users', user.uid));
  if (!snap.exists()) { await signOut(auth); window.location.href = 'login.html'; return; }
  currentUser = { ...snap.data(), uid: user.uid };
  currentRole = currentUser.role;
  navUser.textContent = currentUser.name;
  backLink.href = currentRole === 'admin' ? 'admin.html' : 'student.html';
  if (currentRole === 'admin') {
    adminBtnWrap.classList.remove('hidden');
    await loadAllStudents();
  }
  await loadMyReads();
  loader.classList.add('hidden');
  app.classList.remove('hidden');
  subscribeAnnouncements();
});

async function loadAllStudents() {
  const snap = await getDocs(query(collection(db, 'users'), where('role', '==', 'student')));
  snap.forEach(d => { allStudents[d.id] = { name: d.data().name }; });
}

async function loadMyReads() {
  const q = query(collection(db, 'announcementReads'), where('userId', '==', currentUser.uid));
  const snap = await getDocs(q);
  snap.forEach(d => myReads.add(d.data().annId));
}

// ── Live listener ─────────────────────────────────────────────
function subscribeAnnouncements() {
  const q = query(collection(db, 'announcements'), orderBy('createdAt', 'desc'));
  unsubAnn = onSnapshot(q, snap => {
    allAnn = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderFeed();
    renderStats();
  }, () => {
    onSnapshot(collection(db, 'announcements'), snap => {
      allAnn = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      renderFeed(); renderStats();
    });
  });
}

// ── Stats ─────────────────────────────────────────────────────
function renderStats() {
  const unread = allAnn.filter(a => !myReads.has(a.id)).length;
  const urgent = allAnn.filter(a => a.priority === 'urgent').length;
  annStatsRow.innerHTML = [
    { label: 'Total', val: allAnn.length,  color: 'var(--text-primary)' },
    { label: 'Unread', val: unread,        color: 'var(--primary-light)' },
    { label: 'Urgent', val: urgent,        color: 'var(--danger)' },
    { label: 'Pinned', val: allAnn.filter(a => a.pinned).length, color: '#fcd34d' },
  ].map(s => `
    <div class="ann-stat-chip">
      <div class="val" style="color:${s.color}">${s.val}</div>
      <div class="lbl">${s.label}</div>
    </div>`).join('');
}

// ── Render feed ───────────────────────────────────────────────
function renderFeed() {
  const pinned   = allAnn.filter(a => a.pinned);
  const unpinned = allAnn.filter(a => !a.pinned);

  // Sort by priority then date within each group
  const sort = arr => [...arr].sort((a, b) =>
    (PRI_ORDER[a.priority] ?? 9) - (PRI_ORDER[b.priority] ?? 9) ||
    (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

  // ── Pinned section ──
  if (filterMode === 'all' || filterMode === 'pinned') {
    const pins = filterAnn(sort(pinned));
    if (pins.length > 0 && filterMode !== 'pinned') {
      pinnedSec.classList.remove('hidden');
      pinnedSec.innerHTML = `
        <div class="pinned-section">
          <div class="pinned-section-title">📌 Pinned</div>
          <div style="display:flex;flex-direction:column;gap:.75rem;">
            ${pins.map(a => annCard(a, true)).join('')}
          </div>
        </div>`;
    } else {
      pinnedSec.classList.add('hidden');
    }
  } else {
    pinnedSec.classList.add('hidden');
  }

  // ── Main feed ──
  let list = filterMode === 'pinned' ? sort(pinned) : sort(unpinned);
  list = filterAnn(list);

  if (list.length === 0 && (filterMode === 'all' ? pinned.length > 0 : true)) {
    if (filterMode === 'all' && allAnn.length > 0) {
      annFeed.innerHTML = '';
      return;
    }
    annFeed.innerHTML = `<div class="card" style="text-align:center;padding:3rem;">
      <div style="font-size:2rem;margin-bottom:.75rem;">📭</div>
      <div style="font-weight:700;">${filterMode === 'unread' ? 'All caught up! Nothing unread.' : 'No announcements here.'}</div>
    </div>`;
    return;
  }

  annFeed.innerHTML = list.map(a => annCard(a, false)).join('');
}

function filterAnn(list) {
  if (filterMode === 'all')       return list;
  if (filterMode === 'unread')    return list.filter(a => !myReads.has(a.id));
  if (filterMode === 'urgent')    return list.filter(a => a.priority === 'urgent');
  if (filterMode === 'important') return list.filter(a => a.priority === 'important');
  if (filterMode === 'pinned')    return list.filter(a => a.pinned);
  return list;
}

function annCard(a, isInPinnedSection) {
  const cfg     = PRI_CONFIG[a.priority] || PRI_CONFIG.info;
  const isRead  = myReads.has(a.id);
  const timeAgo = formatTimeAgo(a.createdAt?.toDate?.() || new Date());
  const reads   = a.readCount || 0;

  return `
    <div class="ann-card ${cfg.cls}" style="${isRead && !isInPinnedSection ? 'opacity:.75;' : ''}">
      <div class="ann-header">
        ${!isRead ? '<div class="ann-unread-dot"></div>' : '<div style="width:9px;flex-shrink:0;"></div>'}
        <div class="ann-title">
          ${escHtml(a.title)}
          ${a.pinned && !isInPinnedSection ? '<span class="pin-banner">📌 Pinned</span>' : ''}
        </div>
        <span class="pri-badge ${cfg.badge}" style="flex-shrink:0;">${cfg.icon} ${cfg.label}</span>
      </div>
      <div class="ann-body">${escHtml(a.body || a.message || '')}</div>
      <div class="ann-meta">
        <span>📅 ${timeAgo}</span>
        ${a.postedBy ? `<span>· 👤 ${escHtml(a.postedByName || 'Admin')}</span>` : ''}
        ${currentRole === 'admin' ? `<span class="read-count">· 👁 ${reads} read</span>` : ''}
        ${!isRead && currentRole === 'student'
          ? `<button class="btn btn-outline btn-sm" style="margin-left:auto;" onclick="window.annApp.markRead('${a.id}')">Mark as Read ✓</button>`
          : isRead ? '<span style="margin-left:auto;font-size:.7rem;color:var(--success);">✓ Read</span>' : ''}
        ${currentRole === 'admin' ? `
          <div style="margin-left:auto;display:flex;gap:.4rem;">
            <button class="btn btn-outline btn-sm" onclick="window.annApp.viewReads('${a.id}')">👁 ${reads}</button>
            <button class="btn btn-outline btn-sm" onclick="window.annApp.togglePin('${a.id}',${!a.pinned})">${a.pinned ? '📍 Unpin' : '📌 Pin'}</button>
            <button class="action-btn action-btn-edit"   onclick="window.annApp.openModal('${a.id}')">✏️</button>
            <button class="action-btn action-btn-delete" onclick="window.annApp.deleteAnn('${a.id}')">🗑️</button>
          </div>` : ''}
      </div>
    </div>`;
}

// ── Mark as Read ──────────────────────────────────────────────
async function markRead(annId) {
  if (myReads.has(annId)) return;
  const ann = allAnn.find(a => a.id === annId);
  try {
    await setDoc(doc(db, 'announcementReads', `${currentUser.uid}_${annId}`), {
      annId, userId: currentUser.uid, userName: currentUser.name,
      readAt: Timestamp.now()
    });
    await updateDoc(doc(db, 'announcements', annId), { readCount: (ann?.readCount || 0) + 1 });
    myReads.add(annId);
    renderFeed(); renderStats();
    showToast('Marked as read.', 'success');
  } catch (err) { showToast(`Error: ${err.message}`, 'error'); }
}

// ── Toggle Pin (Admin) ─────────────────────────────────────────
async function togglePin(annId, pin) {
  await updateDoc(doc(db, 'announcements', annId), { pinned: pin });
  showToast(pin ? 'Announcement pinned! 📌' : 'Unpinned.', 'success');
}

// ── View Reads (Admin) ─────────────────────────────────────────
async function viewReads(annId) {
  const ann  = allAnn.find(a => a.id === annId);
  const q    = query(collection(db, 'announcementReads'), where('annId', '==', annId));
  const snap = await getDocs(q);
  const reads= snap.docs.map(d => d.data()).sort((a, b) => (a.userName || '').localeCompare(b.userName || ''));

  document.getElementById('reads-modal-title').textContent = `👁 Read By — ${ann?.title}`;
  const body = document.getElementById('reads-modal-body');
  body.innerHTML = reads.length === 0
    ? '<p class="text-muted text-center" style="padding:2rem;">Nobody has read this yet.</p>'
    : `<div class="mb-2"><span class="badge badge-success">${reads.length} of ${Object.keys(allStudents).length} students read</span></div>` +
      reads.map(r => `
        <div style="display:flex;align-items:center;gap:.6rem;padding:.5rem 0;border-bottom:1px solid var(--border);">
          <div style="flex:1;font-size:.875rem;font-weight:600;">${escHtml(r.userName || '—')}</div>
          <div class="text-muted text-xs">${formatTimeAgo(r.readAt?.toDate?.() || new Date())}</div>
        </div>`).join('');
  document.getElementById('reads-modal').classList.remove('hidden');
}
function closeReadsModal() { document.getElementById('reads-modal').classList.add('hidden'); }

// ── Modal ─────────────────────────────────────────────────────
function openModal(id = null) {
  editingId = id;
  const a = id ? allAnn.find(x => x.id === id) : null;
  document.getElementById('ann-modal-title').textContent = id ? '✏️ Edit Announcement' : '📣 New Announcement';
  document.getElementById('a-title').value    = a?.title    || '';
  document.getElementById('a-body').value     = a?.body || a?.message || '';
  document.getElementById('a-priority').value = a?.priority || 'info';
  document.getElementById('a-target').value   = a?.target   || 'all';
  document.getElementById('a-pin').checked    = a?.pinned   || false;
  saveBtn.textContent = id ? 'Update' : 'Post';
  modalAlert.innerHTML = '';
  modalOverlay.classList.remove('hidden');
}
function closeModal() { modalOverlay.classList.add('hidden'); editingId = null; }

async function saveAnnouncement() {
  const title    = document.getElementById('a-title').value.trim();
  const body     = document.getElementById('a-body').value.trim();
  const priority = document.getElementById('a-priority').value;
  const target   = document.getElementById('a-target').value;
  const pinned   = document.getElementById('a-pin').checked;

  if (!title) { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ Title required.</div>'; return; }
  if (!body)  { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ Message required.</div>'; return; }

  saveBtn.disabled = true; saveBtn.innerHTML = '<span class="loader"></span>';

  const data = {
    title, body, priority, target, pinned,
    postedBy:     currentUser.uid,
    postedByName: currentUser.name,
    updatedAt:    Timestamp.now()
  };

  try {
    if (editingId) {
      await updateDoc(doc(db, 'announcements', editingId), data);
      showToast('Announcement updated.', 'success');
    } else {
      await addDoc(collection(db, 'announcements'), {
        ...data, createdAt: Timestamp.now(), readCount: 0
      });
      showToast('Announcement posted! 📣', 'success');
    }
    closeModal();
  } catch (err) {
    modalAlert.innerHTML = `<div class="alert alert-error">❌ ${err.message}</div>`;
  } finally {
    saveBtn.disabled = false; saveBtn.textContent = editingId ? 'Update' : 'Post';
  }
}

async function deleteAnn(id) {
  const a = allAnn.find(x => x.id === id);
  if (!confirm(`Delete announcement "${a?.title}"?`)) return;
  try { await deleteDoc(doc(db, 'announcements', id)); showToast('Announcement deleted.', 'success'); }
  catch (err) { showToast(`Error: ${err.message}`, 'error'); }
}

// ── Public API ─────────────────────────────────────────────────
window.annApp = {
  setFilter(f) {
    filterMode = f;
    document.querySelectorAll('.filter-pill').forEach(p => p.classList.toggle('active', p.dataset.f === f));
    renderFeed();
  },
  openModal, closeModal, saveAnnouncement, deleteAnn,
  markRead, togglePin, viewReads, closeReadsModal,
  async logout() { if (unsubAnn) unsubAnn(); await signOut(auth); window.location.href = 'login.html'; }
};

// ── Utility ───────────────────────────────────────────────────
function formatTimeAgo(date) {
  if (!date) return '—';
  const diff = Date.now() - date.getTime();
  if (diff < 60000)     return 'just now';
  if (diff < 3600000)   return `${Math.floor(diff/60000)}m ago`;
  if (diff < 86400000)  return `${Math.floor(diff/3600000)}h ago`;
  if (diff < 604800000) return `${Math.floor(diff/86400000)}d ago`;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
function escHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
