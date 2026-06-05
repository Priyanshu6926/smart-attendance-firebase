// ============================================================
// js/analytics.js  –  Advanced Analytics Dashboard
//
// Reads: attendance, marks, users, leaves collections
// Computes:
//   • KPIs (sessions, avg attendance, at-risk count, avg marks)
//   • Daily trend line chart
//   • Attendance distribution donut
//   • Subject-wise bar chart
//   • Marks vs Attendance scatter
//   • At-risk table with classes-needed calculation
//   • Smart AI-style insights (rule-based)
// Works for both Admin (class-wide) and Student (own data)
// ============================================================

import { auth, db } from '../firebase-config.js';
import { onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js";
import {
  doc, getDoc, collection, query, where, orderBy,
  getDocs, Timestamp
} from "https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js";

// ── Chart.js global defaults ──────────────────────────────────
Chart.defaults.color          = '#94a3b8';
Chart.defaults.borderColor    = 'rgba(255,255,255,0.07)';
Chart.defaults.font.family    = "'Inter','system-ui',sans-serif";
Chart.defaults.font.size      = 12;
Chart.defaults.plugins.legend.display = false;
Chart.defaults.plugins.tooltip.backgroundColor = '#1e293b';
Chart.defaults.plugins.tooltip.borderColor      = 'rgba(255,255,255,.1)';
Chart.defaults.plugins.tooltip.borderWidth      = 1;
Chart.defaults.plugins.tooltip.padding          = 10;

// ── State ─────────────────────────────────────────────────────
let currentUser  = null;
let currentRole  = null;
let periodDays   = 30;
let charts       = {};   // { trendChart, distChart, subjectChart, scatterChart }

// ── DOM refs ──────────────────────────────────────────────────
const loader   = document.getElementById('global-loader');
const app      = document.getElementById('app');
const backLink = document.getElementById('back-link');
const navUser  = document.getElementById('nav-user');

// ── Auth guard ────────────────────────────────────────────────
onAuthStateChanged(auth, async user => {
  if (!user) { window.location.href = 'login.html'; return; }
  const snap = await getDoc(doc(db, 'users', user.uid));
  if (!snap.exists()) { await signOut(auth); window.location.href = 'login.html'; return; }
  currentUser = { ...snap.data(), uid: user.uid };
  currentRole = currentUser.role;
  navUser.textContent = currentUser.name;
  backLink.href = currentRole === 'admin' ? 'admin.html' : 'student.html';
  document.getElementById('analytics-subtitle').textContent =
    currentRole === 'admin'
      ? 'Class-wide attendance trends, performance insights, and at-risk detection.'
      : 'Your personal attendance trend, performance, and progress insights.';
  if (currentRole === 'admin') document.getElementById('at-risk-section').classList.remove('hidden');
  loader.classList.add('hidden');
  app.classList.remove('hidden');
  await loadAll();
});

// ── Load all data ─────────────────────────────────────────────
async function loadAll() {
  const since = new Date(Date.now() - periodDays * 86400000);

  const [attSnap, marksSnap, usersSnap] = await Promise.all([
    currentRole === 'admin'
      ? getDocs(query(collection(db, 'attendance'), where('timestamp', '>=', Timestamp.fromDate(since)), orderBy('timestamp', 'asc')))
      : getDocs(query(collection(db, 'attendance'), where('userId', '==', currentUser.uid), where('timestamp', '>=', Timestamp.fromDate(since)), orderBy('timestamp', 'asc'))),
    currentRole === 'admin'
      ? getDocs(collection(db, 'marks'))
      : getDocs(query(collection(db, 'marks'), where('studentId', '==', currentUser.uid))),
    currentRole === 'admin'
      ? getDocs(query(collection(db, 'users'), where('role', '==', 'student')))
      : null
  ]);

  const attendance = attSnap.docs.map(d => d.data());
  const marks      = marksSnap.docs.map(d => d.data());
  const students   = usersSnap ? usersSnap.docs.map(d => ({ uid: d.id, ...d.data() })) : [currentUser];

  computeAll({ attendance, marks, students });
}

// ── Master compute ─────────────────────────────────────────────
function computeAll({ attendance, marks, students }) {
  // ── KPIs ──
  const totalSessions = countUniqueSessions(attendance);
  const studentCount  = students.length;

  // Per-student attendance
  const perStudent = buildPerStudent(attendance, students);
  const avgAtt     = perStudent.length
    ? Math.round(perStudent.reduce((s, x) => s + x.pct, 0) / perStudent.length)
    : 0;
  const atRisk     = perStudent.filter(x => x.pct < 75);
  const topStudent = [...perStudent].sort((a, b) => b.pct - a.pct)[0];

  // Avg marks
  const avgMarks = marks.length
    ? Math.round(marks.reduce((s, m) => s + (m.marks || 0), 0) / marks.length)
    : 0;

  // Update KPIs
  document.getElementById('kpi-sessions').textContent   = totalSessions;
  document.getElementById('kpi-students').textContent   = studentCount;
  document.getElementById('kpi-avg-att').textContent    = `${avgAtt}%`;
  document.getElementById('kpi-at-risk').textContent    = atRisk.length;
  document.getElementById('kpi-avg-marks').textContent  = avgMarks > 0 ? `${avgMarks}%` : '—';
  document.getElementById('kpi-top-student').textContent = topStudent?.name?.split(' ')[0] || '—';

  const attDelta = document.getElementById('kpi-avg-att-delta');
  attDelta.textContent = avgAtt >= 75 ? `✅ Class avg above 75%` : `⚠️ Below 75% threshold`;
  attDelta.className = `kpi-delta ${avgAtt >= 75 ? 'delta-up' : 'delta-down'}`;

  // Draw charts
  drawTrendChart(attendance);
  drawDistChart(perStudent);
  drawSubjectChart(attendance, marks);
  drawScatterChart(perStudent, marks, students);

  // At-risk table (admin)
  if (currentRole === 'admin') renderAtRiskTable(atRisk, totalSessions);

  // Smart insights
  generateInsights({ avgAtt, atRisk, perStudent, marks, avgMarks, totalSessions, students });
}

// ── Build per-student attendance ──────────────────────────────
function buildPerStudent(attendance, students) {
  const sessions = countUniqueSessions(attendance);
  return students.map(s => {
    const present = attendance.filter(a => a.userId === s.uid && a.status === 'present').length;
    const pct     = sessions > 0 ? Math.round((present / sessions) * 100) : 0;
    return { uid: s.uid, name: s.name || s.displayName || '—', present, total: sessions, pct };
  });
}

function countUniqueSessions(attendance) {
  const dateSet = new Set();
  attendance.forEach(a => {
    if (a.timestamp) {
      const d = a.timestamp.toDate ? a.timestamp.toDate() : new Date(a.timestamp);
      dateSet.add(d.toLocaleDateString('en-CA'));
    }
  });
  return dateSet.size;
}

// ── Chart 1: Attendance Trend (line) ─────────────────────────
function drawTrendChart(attendance) {
  document.getElementById('trend-period-label').textContent = `(last ${periodDays} days)`;

  // Group by date
  const byDate = {};
  attendance.forEach(a => {
    if (!a.timestamp) return;
    const d   = a.timestamp.toDate ? a.timestamp.toDate() : new Date(a.timestamp);
    const key = d.toLocaleDateString('en-CA');
    if (!byDate[key]) byDate[key] = { present: 0, total: 0 };
    byDate[key].total++;
    if (a.status === 'present') byDate[key].present++;
  });

  const sorted = Object.entries(byDate).sort((a, b) => a[0].localeCompare(b[0]));
  const labels = sorted.map(([d]) => new Date(d+'T00:00:00').toLocaleDateString('en-IN', { day:'numeric', month:'short' }));
  const data   = sorted.map(([, v]) => v.total > 0 ? Math.round((v.present / v.total) * 100) : 0);

  destroyChart('trendChart');
  const ctx = document.getElementById('trend-chart').getContext('2d');
  charts.trendChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Attendance %',
        data,
        borderColor: '#4f46e5',
        backgroundColor: 'rgba(79,70,229,0.12)',
        fill: true,
        tension: .4,
        pointRadius: data.length > 30 ? 0 : 4,
        pointHoverRadius: 6,
        pointBackgroundColor: '#4f46e5',
        borderWidth: 2.5,
      }, {
        label: '75% threshold',
        data: new Array(labels.length).fill(75),
        borderColor: 'rgba(239,68,68,.5)',
        borderDash: [6, 4],
        borderWidth: 1.5,
        pointRadius: 0,
        fill: false,
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: { min: 0, max: 100, ticks: { callback: v => v + '%' }, grid: { color: 'rgba(255,255,255,.05)' } },
        x: { grid: { display: false }, ticks: { maxTicksLimit: 10 } }
      }
    }
  });
}

// ── Chart 2: Distribution Donut ───────────────────────────────
function drawDistChart(perStudent) {
  const excellent = perStudent.filter(s => s.pct >= 90).length;
  const good      = perStudent.filter(s => s.pct >= 75 && s.pct < 90).length;
  const warning   = perStudent.filter(s => s.pct >= 60 && s.pct < 75).length;
  const critical  = perStudent.filter(s => s.pct < 60).length;

  const legendHtml = [
    { label: 'Excellent (≥90%)', val: excellent, color: '#10b981' },
    { label: 'Good (75–89%)',    val: good,      color: '#4f46e5' },
    { label: 'Warning (60–74%)',  val: warning,   color: '#f59e0b' },
    { label: 'Critical (<60%)',  val: critical,  color: '#ef4444' },
  ].map(b => `
    <div class="perf-band">
      <div class="perf-color-dot" style="background:${b.color}"></div>
      <div style="flex:1;font-size:.8rem;">${b.label}</div>
      <div style="font-size:.82rem;font-weight:700;">${b.val}</div>
    </div>`).join('');
  document.getElementById('dist-legend').innerHTML = legendHtml;

  destroyChart('distChart');
  const ctx = document.getElementById('dist-chart').getContext('2d');
  charts.distChart = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: ['Excellent', 'Good', 'Warning', 'Critical'],
      datasets: [{
        data: [excellent, good, warning, critical],
        backgroundColor: ['#10b981','#4f46e5','#f59e0b','#ef4444'],
        borderWidth: 2, borderColor: '#0f0f1a',
        hoverBorderWidth: 0,
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      cutout: '70%',
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: ctx => ` ${ctx.label}: ${ctx.parsed} students` } }
      }
    }
  });
}

// ── Chart 3: Subject-wise bar ─────────────────────────────────
function drawSubjectChart(attendance, marks) {
  // Group attendance by subject field (use marks subjects as reference)
  const subjects = [...new Set(marks.map(m => m.subject).filter(Boolean))];
  if (subjects.length === 0) {
    // Fall back to a simple overall bar
    const ctx = document.getElementById('subject-chart').getContext('2d');
    ctx.fillStyle = '#475569';
    ctx.textAlign = 'center';
    ctx.fillText('No marks data yet', ctx.canvas.width/2, 110);
    return;
  }

  // Average marks per subject
  const subjectData = subjects.map(sub => {
    const subMarks = marks.filter(m => m.subject === sub);
    const avg = subMarks.length
      ? Math.round(subMarks.reduce((s, m) => s + (m.marks || 0), 0) / subMarks.length)
      : 0;
    return { subject: sub, avg };
  }).sort((a, b) => b.avg - a.avg);

  destroyChart('subjectChart');
  const ctx = document.getElementById('subject-chart').getContext('2d');
  charts.subjectChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: subjectData.map(s => s.subject),
      datasets: [{
        label: 'Avg Score',
        data: subjectData.map(s => s.avg),
        backgroundColor: ['#4f46e5','#06b6d4','#10b981','#f59e0b','#ef4444','#8b5cf6','#ec4899'],
        borderRadius: 6,
        borderWidth: 0,
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: { min: 0, max: 100, ticks: { callback: v => v+'%' }, grid: { color: 'rgba(255,255,255,.05)' } },
        x: { grid: { display: false }, ticks: { maxRotation: 30 } }
      }
    }
  });
}

// ── Chart 4: Marks vs Attendance Scatter ──────────────────────
function drawScatterChart(perStudent, marks, students) {
  const points = perStudent.map(s => {
    const studentMarks = marks.filter(m => m.studentId === s.uid);
    const avgMark = studentMarks.length
      ? Math.round(studentMarks.reduce((acc, m) => acc + (m.marks || 0), 0) / studentMarks.length)
      : null;
    return avgMark !== null ? { x: s.pct, y: avgMark, name: s.name } : null;
  }).filter(Boolean);

  destroyChart('scatterChart');
  const ctx = document.getElementById('scatter-chart').getContext('2d');
  charts.scatterChart = new Chart(ctx, {
    type: 'scatter',
    data: {
      datasets: [{
        label: 'Students',
        data: points.map(p => ({ x: p.x, y: p.y })),
        backgroundColor: points.map(p =>
          p.x < 60 || p.y < 40 ? 'rgba(239,68,68,.7)' :
          p.x < 75              ? 'rgba(245,158,11,.7)' :
                                  'rgba(79,70,229,.7)'
        ),
        pointRadius: 7,
        pointHoverRadius: 10,
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const p = points[ctx.dataIndex];
              return ` ${p?.name || 'Student'}: Att ${ctx.parsed.x}% | Score ${ctx.parsed.y}%`;
            }
          }
        }
      },
      scales: {
        x: { min: 0, max: 100, title: { display: true, text: 'Attendance %', color:'#64748b' }, ticks: { callback: v => v+'%' }, grid: { color: 'rgba(255,255,255,.05)' } },
        y: { min: 0, max: 100, title: { display: true, text: 'Avg Score %', color:'#64748b' }, ticks: { callback: v => v+'%' }, grid: { color: 'rgba(255,255,255,.05)' } }
      }
    }
  });
}

// ── At-Risk Table ─────────────────────────────────────────────
function renderAtRiskTable(atRisk, totalSessions) {
  const badge = document.getElementById('at-risk-count-badge');
  badge.textContent = `${atRisk.length} students`;
  badge.style.background = atRisk.length > 0 ? 'rgba(239,68,68,.2)' : 'rgba(16,185,129,.2)';
  badge.style.color      = atRisk.length > 0 ? '#fca5a5' : '#6ee7b7';

  const tbody = document.getElementById('at-risk-tbody');
  if (atRisk.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--success);padding:2rem;">🎉 No at-risk students! Everyone above 75%.</td></tr>`;
    return;
  }

  const sorted = [...atRisk].sort((a, b) => a.pct - b.pct);
  tbody.innerHTML = sorted.map((s, i) => {
    // Classes needed to reach 75%: solve (present + x)/(total + x) = 0.75
    const needed = s.pct >= 75 ? 0 : Math.ceil((0.75 * s.total - s.present) / 0.25);
    const riskCls = s.pct < 50 ? 'risk-critical' : s.pct < 65 ? 'risk-warning' : 'risk-caution';
    const riskLabel = s.pct < 50 ? '🔴 Critical' : s.pct < 65 ? '🟠 High' : '🟡 Medium';
    const barColor  = s.pct < 50 ? '#ef4444' : s.pct < 65 ? '#f59e0b' : '#f97316';

    return `
      <tr>
        <td class="text-muted">${i+1}</td>
        <td style="font-weight:600;">${escHtml(s.name)}</td>
        <td>
          <div class="att-mini-bar">
            <div class="att-mini-track">
              <div class="att-mini-fill" style="width:${s.pct}%;background:${barColor};"></div>
            </div>
            <span style="min-width:36px;font-weight:700;color:${barColor};">${s.pct}%</span>
          </div>
        </td>
        <td>${s.present}</td>
        <td>${s.total}</td>
        <td style="font-weight:700;color:var(--primary-light);">${needed} classes</td>
        <td class="${riskCls}">${riskLabel}</td>
      </tr>`;
  }).join('');
}

// ── Smart Insights (Rule-based AI) ────────────────────────────
function generateInsights({ avgAtt, atRisk, perStudent, marks, avgMarks, totalSessions, students }) {
  const insights = [];

  // Insight 1: Attendance health
  if (avgAtt >= 85) {
    insights.push({ icon:'🌟', text:`Class attendance is excellent at <b>${avgAtt}%</b>. Keep it up!` });
  } else if (avgAtt >= 75) {
    insights.push({ icon:'✅', text:`Class attendance is <b>${avgAtt}%</b> — above the 75% threshold.` });
  } else {
    insights.push({ icon:'🚨', text:`Class attendance is <b>${avgAtt}%</b>, which is below the 75% minimum. Immediate intervention needed.` });
  }

  // Insight 2: At-risk
  if (atRisk.length === 0) {
    insights.push({ icon:'🏆', text:'No students are at risk. All students maintain above 75% attendance.' });
  } else {
    const pct = Math.round((atRisk.length / students.length) * 100);
    insights.push({ icon:'⚠️', text:`<b>${atRisk.length} student${atRisk.length>1?'s':''} (${pct}%)</b> are below the 75% attendance threshold and may be barred from exams.` });
  }

  // Insight 3: Marks correlation
  if (marks.length > 0 && avgMarks > 0) {
    const highAttHighMarks = perStudent.filter(s => {
      const sm = marks.filter(m => m.studentId === s.uid);
      const avg = sm.length ? sm.reduce((a, m) => a + (m.marks||0), 0) / sm.length : 0;
      return s.pct >= 75 && avg >= 60;
    }).length;
    if (perStudent.length > 0) {
      const corr = Math.round((highAttHighMarks / perStudent.length) * 100);
      insights.push({ icon:'📊', text:`<b>${corr}%</b> of students with ≥75% attendance also score well in exams — showing a positive correlation.` });
    }
  }

  // Insight 4: Sessions
  if (totalSessions > 0) {
    const rate = Math.round(totalSessions / (periodDays / 7));
    insights.push({ icon:'📅', text:`<b>${totalSessions} classes</b> held in the last ${periodDays} days (~${rate} per week).` });
  }

  // Insight 5: Top performer
  const top3 = [...perStudent].sort((a, b) => b.pct - a.pct).slice(0, 3);
  if (top3.length > 0) {
    insights.push({ icon:'🥇', text:`Top 3 attendance: ${top3.map(s => `<b>${s.name.split(' ')[0]}</b> (${s.pct}%)`).join(', ')}.` });
  }

  // Insight 6: Most improved or most declining
  const critical = [...perStudent].filter(s => s.pct < 50);
  if (critical.length > 0) {
    insights.push({ icon:'🔴', text:`<b>${critical.length} student${critical.length>1?'s':''}</b> below 50% attendance — escalation recommended.` });
  }

  const panel = document.getElementById('insights-panel');
  panel.innerHTML = insights.map(ins => `
    <div class="insight-card">
      <div class="insight-icon">${ins.icon}</div>
      <div class="insight-text">${ins.text}</div>
    </div>`).join('');
}

// ── Period control ─────────────────────────────────────────────
async function setPeriod(days) {
  periodDays = days;
  document.querySelectorAll('.period-btn').forEach(b =>
    b.classList.toggle('active', parseInt(b.dataset.p) === days));
  destroyAllCharts();
  await loadAll();
}

async function refresh() { destroyAllCharts(); await loadAll(); }

function destroyChart(key) { if (charts[key]) { charts[key].destroy(); delete charts[key]; } }
function destroyAllCharts() { Object.keys(charts).forEach(k => destroyChart(k)); }

// ── Public API ─────────────────────────────────────────────────
window.analyticsApp = {
  setPeriod, refresh,
  async logout() { await signOut(auth); window.location.href = 'login.html'; }
};

function escHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
