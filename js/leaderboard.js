// ============================================================
// js/leaderboard.js  –  Class Leaderboard + Attendance Prediction
// Rankings: combined score (60% attendance + 40% marks)
// Prediction: days until 75% drop, classes needed to improve
// ============================================================

import { auth, db } from '../firebase-config.js';
import { onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import {
  collection, query, where, getDocs, doc, getDoc
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";
import { showToast } from './toast.js';

// ── DOM refs ──────────────────────────────────────────────────
const loader      = document.getElementById('global-loader');
const app         = document.getElementById('app');
const podiumEl    = document.getElementById('podium');
const lbTbody     = document.getElementById('lb-tbody');
const lbCount     = document.getElementById('lb-count');
const lastUpdated = document.getElementById('last-updated');
const predCard    = document.getElementById('prediction-card');
const predGrid    = document.getElementById('prediction-grid');

// ── State ─────────────────────────────────────────────────────
let currentUser = null;
let currentRole = null;
let rankData    = [];   // sorted combined
let sortMode    = 'combined';

// ── Auth guard ────────────────────────────────────────────────
onAuthStateChanged(auth, async user => {
  if (!user) { window.location.href = 'login.html'; return; }

  const snap = await getDoc(doc(db, 'users', user.uid));
  if (!snap.exists()) { await signOut(auth); window.location.href = 'login.html'; return; }

  currentUser = { ...snap.data(), uid: user.uid };
  currentRole = currentUser.role;

  document.getElementById('nav-user').textContent  = currentUser.name;
  document.getElementById('back-link').href        = currentRole === 'admin' ? 'admin.html' : 'student.html';

  // Admin doesn't need personal prediction
  if (currentRole === 'admin') predCard.classList.add('hidden');

  loader.classList.add('hidden');
  app.classList.remove('hidden');
  await loadLeaderboard();
});

// ── Load all data ─────────────────────────────────────────────
async function loadLeaderboard() {
  try {
    // 1. All students
    const studSnap = await getDocs(query(collection(db, 'users'), where('role', '==', 'student')));
    const students = {};
    studSnap.forEach(d => { students[d.id] = { uid: d.id, ...d.data() }; });

    // 2. All attendance
    const attSnap  = await getDocs(collection(db, 'attendance'));
    const attAll   = attSnap.docs.map(d => d.data());

    // 3. All marks
    const mrkSnap  = await getDocs(collection(db, 'marks'));
    const mrkAll   = mrkSnap.docs.map(d => d.data());

    // 4. Build ranked list
    rankData = Object.values(students).map(s => {
      const myAtt     = attAll.filter(r => r.userId === s.uid);
      const present   = myAtt.filter(r => r.status === 'Present').length;
      const attTotal  = myAtt.length;
      const attPct    = attTotal === 0 ? 0 : Math.round((present / attTotal) * 100);

      const myMrk     = mrkAll.filter(m => m.studentId === s.uid);
      let totalObt    = 0, totalMax = 0;
      myMrk.forEach(m => { totalObt += (m.marksObtained || 0); totalMax += (m.maxMarks || 0); });
      const marksPct  = totalMax === 0 ? null : Math.round((totalObt / totalMax) * 100);

      // Combined: 60% weight attendance + 40% marks (if marks exist, else 100% attendance)
      const combined  = marksPct !== null
        ? Math.round(attPct * 0.6 + marksPct * 0.4)
        : attPct;

      return {
        uid:        s.uid,
        name:       s.name || '—',
        rollNumber: s.rollNumber || '—',
        attPct,
        attTotal,
        present,
        marksPct,
        combined,
        isYou:      s.uid === currentUser?.uid
      };
    });

    renderLeaderboard();
    renderPodium();
    if (currentRole === 'student') renderPrediction(attAll);

    lastUpdated.textContent = `Updated: ${new Date().toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit' })}`;
  } catch (err) {
    showToast(`Error loading leaderboard: ${err.message}`, 'error');
    console.error(err);
  }
}

// ── Sort + Render Table ───────────────────────────────────────
function setSort(mode) {
  sortMode = mode;
  document.querySelectorAll('.sort-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.sort === mode);
  });
  renderLeaderboard();
}

function renderLeaderboard() {
  const sorted = [...rankData].sort((a, b) => {
    if (sortMode === 'attendance') return b.attPct - a.attPct;
    if (sortMode === 'marks')      return (b.marksPct ?? -1) - (a.marksPct ?? -1);
    return b.combined - a.combined;
  });

  lbCount.textContent = `${sorted.length} student${sorted.length !== 1 ? 's' : ''}`;

  if (sorted.length === 0) {
    lbTbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted" style="padding:2rem;">No students registered yet.</td></tr>`;
    return;
  }

  lbTbody.innerHTML = sorted.map((s, i) => {
    const rank    = i + 1;
    const rankCls = rank === 1 ? 'rank-1' : rank === 2 ? 'rank-2' : rank === 3 ? 'rank-3' : 'rank-n';
    const rankEmoji = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : rank;
    const initials = s.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
    const attCol   = s.attPct >= 75 ? 'var(--success)' : s.attPct >= 50 ? 'var(--warning)' : 'var(--danger)';

    return `
      <tr style="${s.isYou ? 'background:rgba(79,70,229,.07);' : ''}">
        <td><div class="lb-rank ${rankCls}">${rankEmoji}</div></td>
        <td><div class="lb-avatar">${initials}</div></td>
        <td>
          <div style="font-weight:${s.isYou ? '800' : '600'};font-size:.875rem;">
            ${escHtml(s.name)}
            ${s.isYou ? '<span class="you-indicator">YOU</span>' : ''}
          </div>
          <div class="text-muted text-xs">${escHtml(s.rollNumber)}</div>
        </td>
        <td>
          <span style="font-weight:700;color:${attCol};">${s.attPct}%</span>
          <div class="text-xs text-muted">${s.present}/${s.attTotal} classes</div>
        </td>
        <td>
          ${s.marksPct !== null
            ? `<span style="font-weight:700;">${s.marksPct}%</span>`
            : '<span class="text-muted text-xs">No marks</span>'}
        </td>
        <td>
          <div style="min-width:120px;">
            <div class="flex-between text-sm mb-1">
              <span style="font-weight:800;font-size:.95rem;">${s.combined}</span>
              <span class="text-muted text-xs">/100</span>
            </div>
            <div class="progress-bar-wrapper">
              <div class="progress-bar-fill" style="width:${s.combined}%;background:linear-gradient(90deg,var(--primary),var(--secondary));"></div>
            </div>
          </div>
        </td>
      </tr>`;
  }).join('');
}

// ── Podium (top 3) ────────────────────────────────────────────
function renderPodium() {
  const top3 = [...rankData].sort((a, b) => b.combined - a.combined).slice(0, 3);
  if (top3.length < 1) { podiumEl.innerHTML = '<p class="text-muted text-center">No data yet.</p>'; return; }

  const clsMap = ['gold','silver','bronze'];
  const emojiMap = ['🥇','🥈','🥉'];
  // Podium order: 2nd (left), 1st (center), 3rd (right)
  const order = [top3[1], top3[0], top3[2]].filter(Boolean);

  podiumEl.innerHTML = order.map((s, idx) => {
    const origIdx = top3.indexOf(s);
    const cls     = clsMap[origIdx];
    const initials= s.name.split(' ').map(w => w[0]).join('').slice(0,2).toUpperCase();
    return `
      <div class="podium-item">
        <div class="podium-avatar ${cls}">${initials}</div>
        <div class="podium-name">${escHtml(s.name)}${s.isYou ? ' 👈' : ''}</div>
        <div class="podium-score">${s.combined}/100</div>
        <div class="podium-block ${cls}">${emojiMap[origIdx]}</div>
      </div>`;
  }).join('');
}

// ── Attendance Prediction ─────────────────────────────────────
function renderPrediction(attAll) {
  const myAtt   = attAll.filter(r => r.userId === currentUser.uid);
  const total   = myAtt.length;
  const present = myAtt.filter(r => r.status === 'Present').length;
  const absent  = total - present;
  const pct     = total === 0 ? 100 : Math.round((present / total) * 100);

  // How many more absences until < 75%?
  // Solve: (present) / (total + x) = 0.75  →  x = (present - 0.75*total) / 0.75
  const absencesAllowed = pct >= 75 && total > 0
    ? Math.floor((present - 0.75 * total) / 0.75)
    : 0;

  // How many consecutive presents to reach 75%?
  // Solve: (present + x) / (total + x) = 0.75  →  x = (0.75*total - present) / 0.25
  const classesNeeded = pct < 75 && total > 0
    ? Math.ceil((0.75 * total - present) / 0.25)
    : 0;

  // Streak (consecutive presents from latest)
  const sorted = [...myAtt].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  let streak = 0;
  for (const r of sorted) {
    if (r.status === 'Present') streak++; else break;
  }

  // Projected end-semester (assume 180 total classes in a semester)
  const TOTAL_SEMESTER = 180;
  const remaining  = Math.max(0, TOTAL_SEMESTER - total);
  const projBest   = total === 0 ? 0 : Math.round(((present + remaining) / TOTAL_SEMESTER) * 100);
  const projWorst  = total === 0 ? 0 : Math.round((present / TOTAL_SEMESTER) * 100);

  predGrid.innerHTML = `
    <div class="prediction-item">
      <div class="prediction-label">Current %</div>
      <div class="prediction-value" style="color:${pct >= 75 ? 'var(--success)' : 'var(--danger)'}">${pct}%</div>
      <div class="prediction-sub">${present} present of ${total} classes</div>
    </div>
    <div class="prediction-item">
      <div class="prediction-label">${pct >= 75 ? 'Absences Allowed' : 'Classes Needed'}</div>
      <div class="prediction-value" style="color:${pct >= 75 ? 'var(--success)' : 'var(--warning)'}">
        ${pct >= 75 ? (absencesAllowed > 0 ? absencesAllowed : '0') : classesNeeded}
      </div>
      <div class="prediction-sub">
        ${pct >= 75
          ? absencesAllowed > 0
            ? `You can miss ${absencesAllowed} more class${absencesAllowed !== 1 ? 'es' : ''} and stay above 75%`
            : 'Cannot miss any more classes!'
          : `Attend ${classesNeeded} consecutive class${classesNeeded !== 1 ? 'es' : ''} to reach 75%`}
      </div>
    </div>
    <div class="prediction-item">
      <div class="prediction-label">Current Streak 🔥</div>
      <div class="prediction-value" style="color:var(--secondary);">${streak}</div>
      <div class="prediction-sub">Consecutive present${streak !== 1 ? 's' : ''}</div>
    </div>
    <div class="prediction-item">
      <div class="prediction-label">Semester Projection</div>
      <div class="prediction-value" style="color:var(--primary-light);">${projBest}%</div>
      <div class="prediction-sub">If you attend all remaining (${remaining}) classes</div>
    </div>`;
}

// ── Public API ────────────────────────────────────────────────
window.lbApp = {
  setSort,
  async logout() {
    await signOut(auth);
    window.location.href = 'login.html';
  }
};

// ── Utility ───────────────────────────────────────────────────
function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
