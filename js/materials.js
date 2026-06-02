// ============================================================
// js/materials.js  –  Study Materials Logic (Student + Admin)
// Admin: add/edit/delete materials with type + subject
// Student: browse, filter, view/open materials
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
let currentUser    = null;
let currentRole    = null;
let allMaterials   = [];
let selectedSubject= 'all';
let editingId      = null;
let unsubMats      = null;

const TYPE_ICONS = { link:'🔗', notes:'📝', video:'🎬', doc:'📄' };

// ── DOM refs ──────────────────────────────────────────────────
const loader       = document.getElementById('global-loader');
const app          = document.getElementById('app');
const backLink     = document.getElementById('back-link');
const navUser      = document.getElementById('nav-user');
const adminBtnWrap = document.getElementById('admin-btn-wrap');
const matCount     = document.getElementById('mat-count');
const modalOverlay = document.getElementById('material-modal');
const modalAlert   = document.getElementById('mat-modal-alert');
const saveBtn      = document.getElementById('mat-save-btn');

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
  loader.classList.add('hidden');
  app.classList.remove('hidden');

  // Toggle URL field based on type
  document.getElementById('m-type').addEventListener('change', e => {
    document.getElementById('m-url-group').style.display = e.target.value === 'notes' ? 'none' : '';
  });

  subscribeMateirals();
});

// ── Live listener ─────────────────────────────────────────────
function subscribeMateirals() {
  const q = query(collection(db, 'materials'), orderBy('createdAt', 'desc'));
  unsubMats = onSnapshot(q, snap => {
    allMaterials = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderSubjectSidebar();
    applyFilters();
  }, () => {
    onSnapshot(collection(db, 'materials'), snap => {
      allMaterials = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        .sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
      renderSubjectSidebar(); applyFilters();
    });
  });
}

// ── Subject sidebar ───────────────────────────────────────────
function renderSubjectSidebar() {
  const subjects = ['all', ...new Set(allMaterials.map(m => m.subject).filter(Boolean).sort())];
  const sidebar  = document.getElementById('subject-sidebar');
  sidebar.innerHTML = subjects.map(sub => {
    const count = sub === 'all' ? allMaterials.length : allMaterials.filter(m => m.subject === sub).length;
    return `
      <button class="subject-filter-btn ${selectedSubject===sub?'active':''}"
        onclick="window.matApp.selectSubject('${escHtml(sub)}')">
        ${sub === 'all' ? '📋 All' : escHtml(sub)}
        <span style="float:right;font-size:.7rem;opacity:.6;">${count}</span>
      </button>`;
  }).join('');
}

// ── Filter + Render ───────────────────────────────────────────
function applyFilters() {
  const search = (document.getElementById('mat-search')?.value || '').toLowerCase().trim();
  const type   =  document.getElementById('mat-type-filter')?.value || '';

  const filtered = allMaterials.filter(m => {
    const matchSubject = selectedSubject === 'all' || m.subject === selectedSubject;
    const matchType    = !type || m.type === type;
    const matchSearch  = !search || (m.title||'').toLowerCase().includes(search)
                      || (m.description||'').toLowerCase().includes(search)
                      || (m.subject||'').toLowerCase().includes(search);
    return matchSubject && matchType && matchSearch;
  });

  matCount.textContent = `${filtered.length} item${filtered.length!==1?'s':''}`;
  renderMaterials(filtered);
}

function renderMaterials(items) {
  const container = document.getElementById('materials-list');
  if (items.length === 0) {
    container.innerHTML = `
      <div class="card" style="text-align:center;padding:3rem;">
        <div style="font-size:2rem;margin-bottom:.75rem;">📭</div>
        <div style="font-weight:700;">No materials found</div>
        <p class="text-muted text-sm mt-1">${currentRole==='admin'?'Click "+ Add Material" to share resources.':'No resources shared yet.'}</p>
      </div>`;
    return;
  }
  container.innerHTML = `<div style="display:flex;flex-direction:column;gap:.875rem;">` +
    items.map(m => {
      const icon = TYPE_ICONS[m.type] || '📄';
      const typeCls = m.type || 'notes';
      const hasLink = m.url && m.type !== 'notes';
      const timeAgo = formatTimeAgo(m.createdAt?.toDate?.() || new Date());
      return `
        <div class="material-card">
          <div class="material-type-icon type-${typeCls}">${icon}</div>
          <div class="material-body">
            <div class="material-title">${escHtml(m.title)}</div>
            ${m.description ? `<div class="material-desc">${escHtml(m.description.slice(0,160))}${m.description.length>160?'…':''}</div>` : ''}
            <div class="material-meta">
              <span class="badge badge-primary" style="font-size:.68rem;">${escHtml(m.subject||'—')}</span>
              <span class="type-badge ${typeCls}">${icon} ${typeCls.charAt(0).toUpperCase()+typeCls.slice(1)}</span>
              <span>🕐 ${timeAgo}</span>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:.4rem;align-items:flex-end;flex-shrink:0;">
            ${hasLink
              ? `<a href="${escHtml(m.url)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">🔗 Open</a>`
              : m.type === 'notes' && m.description
                ? `<button class="btn btn-outline btn-sm" onclick="window.matApp.viewNotes('${m.id}')">👁 View</button>`
                : ''}
            ${currentRole==='admin' ? `
              <button class="action-btn action-btn-edit"   onclick="window.matApp.openModal('${m.id}')">✏️</button>
              <button class="action-btn action-btn-delete" onclick="window.matApp.deleteMaterial('${m.id}')">🗑️</button>` : ''}
          </div>
        </div>`;
    }).join('') + '</div>';
}

// ── View Notes Modal ──────────────────────────────────────────
function viewNotes(id) {
  const m = allMaterials.find(x => x.id === id);
  if (!m) return;
  document.getElementById('view-modal-title').textContent = `📝 ${m.title}`;
  document.getElementById('view-modal-body').textContent  = m.description || 'No content.';
  document.getElementById('view-modal').classList.remove('hidden');
}
function closeViewModal() { document.getElementById('view-modal').classList.add('hidden'); }

// ── Modal ─────────────────────────────────────────────────────
function openModal(id = null) {
  editingId = id;
  const m = id ? allMaterials.find(x => x.id === id) : null;
  document.getElementById('mat-modal-title').textContent = id ? '✏️ Edit Material' : '📚 Add Study Material';
  document.getElementById('m-title').value   = m?.title       || '';
  document.getElementById('m-subject').value = m?.subject     || '';
  document.getElementById('m-type').value    = m?.type        || 'notes';
  document.getElementById('m-url').value     = m?.url         || '';
  document.getElementById('m-desc').value    = m?.description || '';
  document.getElementById('m-url-group').style.display = (m?.type === 'notes' || !m?.type) ? 'none' : '';
  saveBtn.textContent = id ? 'Update' : 'Add Material';
  modalAlert.innerHTML = '';
  modalOverlay.classList.remove('hidden');
}
function closeModal() { modalOverlay.classList.add('hidden'); editingId = null; }

async function saveMaterial() {
  const title   = document.getElementById('m-title').value.trim();
  const subject = document.getElementById('m-subject').value.trim();
  const type    = document.getElementById('m-type').value;
  const url     = document.getElementById('m-url').value.trim();
  const desc    = document.getElementById('m-desc').value.trim();

  if (!title)   { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ Title required.</div>'; return; }
  if (!subject) { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ Subject required.</div>'; return; }
  if (type !== 'notes' && !url) { modalAlert.innerHTML = '<div class="alert alert-error">⚠️ URL required for this type.</div>'; return; }

  saveBtn.disabled = true; saveBtn.innerHTML = '<span class="loader"></span>';

  const data = { title, subject, type, url: url || '', description: desc,
    updatedAt: Timestamp.now(), updatedBy: currentUser.uid };
  try {
    if (editingId) {
      await updateDoc(doc(db, 'materials', editingId), data);
      showToast('Material updated.', 'success');
    } else {
      await addDoc(collection(db, 'materials'), { ...data, createdAt: Timestamp.now(), createdBy: currentUser.uid });
      showToast('Material added!', 'success');
    }
    closeModal();
  } catch (err) {
    modalAlert.innerHTML = `<div class="alert alert-error">❌ ${err.message}</div>`;
  } finally {
    saveBtn.disabled = false; saveBtn.textContent = editingId ? 'Update' : 'Add Material';
  }
}

async function deleteMaterial(id) {
  const m = allMaterials.find(x => x.id === id);
  if (!confirm(`Delete "${m?.title}"?`)) return;
  try { await deleteDoc(doc(db, 'materials', id)); showToast('Material deleted.', 'success'); }
  catch (err) { showToast(`Error: ${err.message}`, 'error'); }
}

// ── Public API ────────────────────────────────────────────────
window.matApp = {
  selectSubject(sub) {
    selectedSubject = sub;
    renderSubjectSidebar(); applyFilters();
  },
  applyFilters, openModal, closeModal, saveMaterial, deleteMaterial,
  viewNotes, closeViewModal,
  async logout() { if (unsubMats) unsubMats(); await signOut(auth); window.location.href = 'login.html'; }
};

// ── Utility ───────────────────────────────────────────────────
function formatTimeAgo(date) {
  const diff = Date.now() - date.getTime();
  if (diff < 60000)      return 'just now';
  if (diff < 3600000)    return `${Math.floor(diff/60000)}m ago`;
  if (diff < 86400000)   return `${Math.floor(diff/3600000)}h ago`;
  if (diff < 604800000)  return `${Math.floor(diff/86400000)}d ago`;
  return date.toLocaleDateString('en-IN', { day:'numeric', month:'short' });
}
function escHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
