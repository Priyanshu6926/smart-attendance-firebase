# 🎓 Smart Attendance & School Management System

<p align="center">
  <b>A full-stack, real-time college management platform built entirely with Firebase</b><br/>
  Role-based dashboards · Live attendance · 20+ modules · Zero backend server
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Firebase-v10-orange?logo=firebase&logoColor=white" alt="Firebase v10"/>
  <img src="https://img.shields.io/badge/Chart.js-v4-ff6384?logo=chartdotjs&logoColor=white" alt="Chart.js v4"/>
  <img src="https://img.shields.io/badge/Vanilla_JS-ES_Modules-f7df1e?logo=javascript&logoColor=black" alt="Vanilla JS"/>
  <img src="https://img.shields.io/badge/CSS-Dark_Mode-1a1a2e?logo=css3&logoColor=blue" alt="CSS Dark Mode"/>
  <img src="https://img.shields.io/badge/Firestore-11_Collections-blue?logo=firebase" alt="Firestore"/>
  <img src="https://img.shields.io/badge/License-MIT-green" alt="MIT License"/>
</p>

---

## ✨ Feature Overview

### 🎓 Student Portal
| Module | Description |
|--------|-------------|
| Module | Description |
|--------|-------------|
| **One-Click Attendance** | Marks present in 1 tap when admin opens a live session — syncs across all devices instantly |
| **Geolocation Verification** | Verifies student proximity (within 500m campus radius via Haversine formula) when marking attendance |
| **PWA & Offline Support** | Installable Web App with Service Worker asset caching and offline fallback |
| **Dark / Light Theme** | Theme switcher supporting dark glassmorphism and crisp light modes |
| **Monthly Calendar** | Interactive attendance calendar with ✅ Present / ❌ Absent highlights, prev/next navigation |
| **Subject Analytics** | Per-subject attendance % with progress bars and "need X more classes" deficit hint |
| **75% Threshold Alert** | Auto warning banner when attendance drops below the 75% requirement |
| **Report Card** | Printable combined attendance + marks report with auto-grade (O/A+/A/B+…F) and PASS/FAIL result |

| **Leaderboard** | Gold/Silver/Bronze ranked class-wide attendance leaderboard — real-time |
| **Announcements** | Priority-coded notice board (🚨 Urgent / ⚠️ Important / ℹ️ Info / ✅ General) with read receipts |
| **Leave Management** | Apply for leave by type, date range, reason. Leave balance tracked against 15-day semester quota |
| **Timetable** | View weekly class schedule; see today's upcoming classes at a glance |
| **Assignments** | Track homework deadlines; submit notes; overdue assignments highlighted in red |
| **Study Materials** | Access notes, video links, and PDFs uploaded by admin, filtered by subject |
| **Exam Schedule** | Live countdown to next exam; see venue, type, and status (Upcoming/Ongoing/Done) |
| **Events** | Browse and register for college events (hackathons, fests, seminars) with seat limits |
| **Library** | See issued books, due dates, and return status |
| **Fee Status** | View fee types, amounts, status, and due dates; partial payment progress bars |
| **ID Card** | Generate a digital student ID card — printable glassmorphism design with simulated barcode |
| **Analytics** | Personal attendance trend, performance insight, and marks-vs-attendance scatter view |
| **Notifications** | Real-time bell icon with unread badge — receives admin alerts instantly |
| **Profile** | Manage name, roll number, branch, year, bio, and password |

### 🛡️ Admin (Faculty) Portal
| Module | Description |
|--------|-------------|
| **Session Control** | Open/close live attendance sessions with subject and date; students see it immediately |
| **Real-time Records** | All attendance records sync live via Firestore `onSnapshot`; filter by student/subject/date/status |
| **CRUD Operations** | Create, edit, delete any attendance record with duplicate prevention |
| **CSV Export** | Export filtered attendance data as a clean `.csv` with one click |
| **Analytics Dashboard** | Chart.js: trend line, distribution donut, subject bar, scatter plot, at-risk table with recovery info |
| **At-Risk Detection** | Identifies students below 75%; shows exactly how many classes needed to recover |
| **Smart Insights** | 6 rule-based auto-generated observations about class health |
| **Marks Entry** | Batch marks entry per subject/exam type; auto-grade and SGPA |
| **Leave Approval** | Inline approve/reject leave applications with remarks; view leave history per student |
| **Send Notifications** | Push custom alerts directly to individual students in real time |
| **Announcements** | Post notices with priority; pin urgent ones; see who read and when |
| **Timetable Management** | Create and edit weekly class schedule |
| **Assignment Posting** | Create assignments with due dates; track submission status |
| **Study Materials** | Upload resources by subject and type |
| **Exam Schedule** | Post exam details with venue, type, date |
| **Events** | Create events with seat limits, dates, and description; see registrations |
| **Library** | Manage books, issue to students, track returns, flag overdue |
| **Fee Management** | Track fee records per student; update payment status; CSV export |
| **ID Card Generator** | Generate ID cards for any student |
| **Report Cards** | Select any student and generate their full printable report card |

### 🔐 Auth & Security
- Email/password login via **Firebase Authentication**
- Role-based access control (Student vs Admin) enforced in **both frontend and Firestore Security Rules**
- Admin accounts protected by a server-side passcode
- Forgot password flow with Firebase email reset
- Password visibility toggle on all password fields

---

## 🗂️ Architecture

```
smart-attendance-firebase/
├── index.html           # Landing page (public)
├── login.html           # Auth page
├── admin.html           # Admin dashboard
├── student.html         # Student dashboard
├── analytics.html       # Advanced analytics (Chart.js)
├── announcements.html   # Notice board
├── assignments.html     # Assignment tracker
├── events.html          # Events & registration
├── exams.html           # Exam schedule
├── fees.html            # Fee management
├── idcard.html          # ID card generator
├── leaderboard.html     # Class leaderboard
├── leave.html           # Leave management
├── library.html         # Library tracker
├── marks.html           # Marks entry & grades
├── materials.html       # Study materials
├── profile.html         # User profile
├── report.html          # Report card
├── timetable.html       # Class timetable
├── 404.html             # Error page
│
├── css/
│   └── style.css        # Complete design system (dark mode, CSS variables)
│
├── js/
│   ├── admin.js         # Admin dashboard logic
│   ├── analytics.js     # Chart.js data engine
│   ├── announcements.js # Real-time notice board
│   ├── assignments.js
│   ├── auth.js          # Login / register flow
│   ├── events.js
│   ├── exams.js
│   ├── fees.js
│   ├── idcard.js
│   ├── leaderboard.js
│   ├── leave.js         # Leave workflow (apply/approve/reject)
│   ├── library.js
│   ├── marks.js
│   ├── materials.js
│   ├── profile.js
│   ├── report.js
│   ├── student.js       # Student dashboard logic
│   ├── timetable.js
│   └── toast.js         # Reusable toast notification utility
│
├── firebase-config.js   # Firebase SDK initialisation
├── firestore.rules      # Granular Firestore Security Rules
├── firestore.indexes.json # Composite index definitions (21 indexes)
└── firebase.json        # Hosting config with security headers + 404 rewrite
```

### Firestore Collections (11)
| Collection | Purpose |
|-----------|---------|
| `users` | User profiles (role, name, rollNumber, branch, year) |
| `attendance` | Per-student per-session attendance records |
| `sessions` | Admin-controlled live attendance sessions |
| `marks` | Per-student per-subject exam marks |
| `notifications` | Real-time admin → student push notifications |
| `announcements` | Priority-tagged notice board posts |
| `announcementReads` | Read receipt tracking per user per announcement |
| `leaves` | Leave applications with approval workflow |
| `eventRegistrations` | Student event registrations |
| `bookIssues` | Library book issue/return records |
| `fees` | Fee records per student per fee type |

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| **Auth** | Firebase Authentication (email/password) |
| **Database** | Cloud Firestore (NoSQL, real-time) |
| **Hosting** | Firebase Hosting |
| **SDK** | Firebase JS SDK v10 (ES Modules, CDN) |
| **Charts** | Chart.js v4 (line, donut, bar, scatter) |
| **Frontend** | Vanilla HTML5, CSS3, JavaScript (ES2022) |
| **CSS** | Custom design system with CSS variables (dark mode) |
| **No Framework** | No React, Vue, or Angular — pure Web APIs |
| **No Build Tool** | No Webpack or Vite — direct ES Module imports |

---

## 🚀 Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) (for Firebase CLI)
- A [Firebase project](https://console.firebase.google.com/)

### 1. Clone the repo
```bash
git clone https://github.com/Priyanshu6926/smart-attendance-firebase.git
cd smart-attendance-firebase
```

### 2. Create Firebase project
1. Go to [Firebase Console](https://console.firebase.google.com/) → New Project
2. Enable **Authentication** → Email/Password provider
3. Enable **Cloud Firestore** (production mode)

### 3. Configure Firebase
Edit `firebase-config.js` with your project credentials:
```js
const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};
```

### 4. Deploy Firestore rules & indexes
```bash
npm install -g firebase-tools
firebase login
firebase use YOUR_PROJECT_ID
firebase deploy --only firestore
```

### 5. Run locally
```bash
python3 -m http.server 8080
# Open http://localhost:8080
```

### 6. Deploy to Firebase Hosting
```bash
firebase deploy --only hosting
```

---

## 📖 Usage

### First Time Setup
1. Open the app and click **Get Started**
2. Register as a **Student** (no passcode needed)
3. Register as an **Admin** (requires the admin passcode set in Firestore)
4. Admin logs in → opens an attendance session
5. Students log in → click the big attendance button to mark present

### Admin Workflow
- Open/Close sessions from the main dashboard
- Enter marks via **Marks** page
- Manage leave requests via **Leave** page
- Post announcements via **Notices** page
- View at-risk students via **Analytics** page

---

## 🏗️ Key Design Decisions

| Decision | Rationale |
|----------|-----------|
| **No backend server** | Firebase BaaS handles auth + database + hosting — zero infrastructure cost |
| **ES Modules + CDN** | No build step needed; fast iteration; works with any static host |
| **Firestore Security Rules** | All access control enforced server-side — frontend JS can't bypass it |
| **onSnapshot listeners** | Real-time UI without polling; Firestore handles WebSocket connection |
| **CSS Variables design system** | Consistent theming, easy to modify, no CSS framework dependency |
| **Role field in Firestore** | Flexible RBAC — role is read server-side via Security Rules, not trusting client claims |

---

## 🔐 Security Notes

- All Firestore rules enforce `isAuth()` before any read/write
- Students can only read/write their own data (`request.auth.uid == resource.data.userId`)
- Admins are verified via a `role == 'admin'` check in Firestore (not just client-side)
- Firebase API key is safe to expose publicly — security is handled by Firestore Rules
- Security headers configured in `firebase.json`: `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`

---

## 📄 License

MIT — free to use, fork, and build upon.

---

<p align="center">Built with ❤️ as a B.Tech IT final project · Firebase · Vanilla JS · No Backend</p>
