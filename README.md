# 🎓 Smart Attendance System

<p align="center">
  <b>A full-stack, real-time attendance management platform built with Firebase</b><br/>
  Role-based dashboards · Live session control · Analytics & CSV export · Notifications
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Firebase-v10-orange?logo=firebase&logoColor=white" alt="Firebase v10"/>
  <img src="https://img.shields.io/badge/Chart.js-v4-ff6384?logo=chartdotjs&logoColor=white" alt="Chart.js"/>
  <img src="https://img.shields.io/badge/Vanilla_JS-ES_Modules-f7df1e?logo=javascript&logoColor=black" alt="Vanilla JS"/>
  <img src="https://img.shields.io/badge/CSS-Dark_Mode-1a1a2e?logo=css3&logoColor=blue" alt="CSS Dark Mode"/>
  <img src="https://img.shields.io/badge/license-MIT-green" alt="MIT License"/>
</p>

---

## ✨ Features

### 🎓 Student Portal
| Feature | Description |
|---------|-------------|
| **One-Click Attendance** | Large circular button — marks present in 1 tap when admin opens a session |
| **Subject-wise Analytics** | Per-subject attendance % with progress bars and "need X more" deficit hint |
| **Monthly Calendar** | Interactive month calendar with ✅ Present / ❌ Absent highlights and prev/next navigation |
| **75% Threshold Alert** | Automatic warning banner when overall attendance drops below 75% |
| **Circular Ring Progress** | Animated SVG ring showing overall attendance % at a glance |
| **Notifications** | Real-time bell icon with unread badge — receives alerts from admin |
| **Full History Table** | Complete log of all attendance records with subject, date, status, and time |

### 🛡️ Admin (Faculty) Portal
| Feature | Description |
|---------|-------------|
| **Session Control** | Open/close live attendance sessions with subject and date — students see changes instantly |
| **Real-time Records** | All attendance records sync live via Firestore `onSnapshot` |
| **Advanced Filters** | Filter by student name, subject, date, and status (Present/Absent) simultaneously |
| **CSV Export** | Download filtered attendance data as a clean `.csv` file with one click |
| **Analytics Dashboard** | Chart.js bar charts: subject-wise attendance % and 7-day weekly trend |
| **Top Attendees** | Gold/Silver/Bronze ranked leaderboard of top-10 students |
| **Student Detail Modal** | Per-student attendance breakdown, stats, and recent records in a modal |
| **Send Notifications** | Push custom alerts directly to individual students in real-time |
| **CRUD Operations** | Create, edit, and delete any attendance record with duplicate prevention |

### 🔐 Auth & Security
- Email/password login and registration via Firebase Authentication
- Role-based access control (Student vs Admin) enforced on both frontend and Firestore Security Rules
- Admin accounts protected by a server-side passcode
- Forgot password flow with Firebase email reset links
- Password visibility toggle on all password fields

---

## 📸 Screenshots

> Open the app locally to see the full UI (see [Running Locally](#-running-locally)).

| Landing Page | Student Dashboard | Admin Analytics |
|---|---|---|
| Hero section with feature cards | Calendar + subject analytics | Chart.js charts + top attendees |

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|------------|
| **Auth** | Firebase Authentication (Email/Password) |
| **Database** | Cloud Firestore (NoSQL, real-time) |
| **Hosting** | Firebase Hosting (optional) |
| **Charts** | Chart.js v4 (via CDN) |
| **Frontend** | HTML5, Vanilla CSS, ES Modules (no build step!) |
| **Font** | Inter (Google Fonts) |
| **Icons** | Emoji-based (no dependency) |

---

## 🗄️ Firestore Data Model

```
Firestore
├── users/                         ← User profiles
│   └── {uid}/
│       ├── uid:          string
│       ├── name:         string
│       ├── email:        string
│       ├── role:         "student" | "admin"
│       ├── rollNumber:   string   (students only)
│       └── createdAt:   ISO timestamp
│
├── attendance/                    ← Attendance records
│   └── {autoId}/
│       ├── userId:       string   → users/{uid}
│       ├── userName:     string
│       ├── userEmail:    string
│       ├── subject:      string
│       ├── date:         "YYYY-MM-DD"
│       ├── status:       "Present" | "Absent"
│       ├── timestamp:    Firestore Timestamp
│       └── createdBy:   string   (admin uid, if admin created)
│
├── settings/
│   └── attendanceSession/         ← Live session control
│       ├── isOpen:       boolean
│       ├── subject:      string
│       ├── date:         "YYYY-MM-DD"
│       ├── startedBy:   string
│       ├── startedAt:   Timestamp
│       └── stoppedAt:   Timestamp | null
│
└── notifications/                 ← Admin → Student alerts
    └── {autoId}/
        ├── targetUid:   string   → users/{uid}
        ├── title:        string
        ├── message:      string
        ├── read:         boolean
        ├── sentBy:       string
        ├── sentByName:  string
        └── createdAt:   Timestamp
```

---

## 🏗️ Architecture

```
Browser (Student)                    Browser (Admin)
       │                                    │
       ▼                                    ▼
  Firebase Auth ──────── Role Check ──── Firebase Auth
       │                                    │
       ▼                                    ▼
  Firestore SDK ◄──── Real-time ──────► Firestore SDK
  (onSnapshot)       Listeners         (onSnapshot)
       │                                    │
       ▼                                    ▼
  Student Dashboard                  Admin Dashboard
  • Mark Attendance                  • Session Control
  • Calendar View                    • CRUD Records
  • Subject Analytics                • Analytics Charts
  • Notifications                    • CSV Export
                                     • Send Notifications
```

**Architecture Pattern:** BaaS (Backend-as-a-Service) — No traditional server required. Firebase handles authentication, database, and real-time sync.

---

## 🚀 Running Locally

### Prerequisites
- A modern browser (Chrome, Firefox, Edge)
- A Firebase project (see [Firebase Setup](#-firebase-setup))

### Option A — VS Code Live Server (Recommended)
1. Install the **Live Server** extension in VS Code
2. Open the project folder in VS Code
3. Right-click `index.html` → **"Open with Live Server"**
4. Browser opens at `http://127.0.0.1:5500`

### Option B — Python HTTP Server
```bash
cd smart-attendance-firebase
python3 -m http.server 8080
# Open: http://localhost:8080
```

### Option C — Node.js serve
```bash
npx serve .
# Follow the URL shown in terminal
```

> ⚠️ **Must be served over HTTP** — ES Modules don't work with `file://` protocol.

---

## 🔥 Firebase Setup

### 1. Create Firebase Project
1. Go to [console.firebase.google.com](https://console.firebase.google.com)
2. Click **"Add project"** → Enter name → Create

### 2. Enable Authentication
1. **Authentication** → **Get started** → **Email/Password** → Enable → Save

### 3. Create Firestore Database
1. **Firestore Database** → **Create database** → **Test mode** → Choose region → Enable

### 4. Deploy Security Rules
In **Firestore → Rules**, paste the contents of [`firestore.rules`](./firestore.rules) → **Publish**.

### 5. Deploy Composite Indexes
In **Firestore → Indexes**, create these composite indexes:
- `attendance`: `userId ASC` + `date DESC`
- `attendance`: `userId ASC` + `subject ASC` + `date ASC`
- `notifications`: `targetUid ASC` + `createdAt DESC`
- `notifications`: `targetUid ASC` + `read ASC`

> Or use the Firebase CLI: `firebase deploy --only firestore:indexes`

### 6. Add Your Config
1. **Project Settings** → **Your apps** → **Web app** → Register
2. Copy the config object
3. Open `firebase-config.js` and replace the placeholder values:

```js
const firebaseConfig = {
  apiKey:            "YOUR_API_KEY",
  authDomain:        "YOUR_PROJECT.firebaseapp.com",
  projectId:         "YOUR_PROJECT_ID",
  storageBucket:     "YOUR_PROJECT.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId:             "YOUR_APP_ID"
};
```

---

## 📁 Project Structure

```
smart-attendance-firebase/
├── index.html              ← Landing page (hero + features)
├── login.html              ← Login / Sign Up / Forgot Password
├── student.html            ← Student dashboard
├── admin.html              ← Admin dashboard
├── profile.html            ← Shared profile page
├── firebase-config.js      ← Firebase SDK initialization
├── firebase.json           ← Firebase project config
├── firestore.rules         ← Firestore security rules
├── firestore.indexes.json  ← Composite index definitions
├── .gitignore
├── SETUP.md                ← Detailed Firebase setup guide
├── README.md               ← This file
├── css/
│   └── style.css           ← Design system v2 (dark mode, tokens, components)
└── js/
    ├── auth.js             ← Login, signup, forgot password
    ├── student.js          ← Student dashboard logic
    ├── admin.js            ← Admin dashboard logic
    ├── profile.js          ← Profile page logic
    └── toast.js            ← Shared toast notification utility
```

---

## 🧪 Testing the App

### Student Flow
1. Go to `login.html` → Sign Up → **Student** role
2. Enter name, roll number, email, password → Create account
3. You land on the **Student Dashboard**
4. Ask admin to open a session, then click **Mark Present**
5. Check the calendar, subject analytics, and attendance history
6. Drop below 75% to see the threshold warning banner

### Admin Flow
1. Go to `login.html` → Sign Up → **Admin** role
2. Enter passcode: `admin123` → Create account
3. You land on the **Admin Dashboard**
4. Enter a subject + date → Click **▶ Start** to open a session
5. Watch student attendance appear in real-time
6. Go to **📈 Analytics** tab to see charts
7. Click **⬇ CSV** to download attendance data
8. Go to **👥 Students** → click **👁 View** on a student → send a notification

---

## 🔒 Security Notes

- Admin passcode (`admin123`) is intentionally simple for demo purposes. In production, move this to Firebase Remote Config or a Cloud Function.
- Firebase config keys (apiKey, etc.) are safe to expose in client-side code — they identify the project, not grant unrestricted access. Firestore Security Rules enforce actual access control.
- Always deploy your `firestore.rules` before going public.

---

## 📄 License

MIT License — free to use, modify, and distribute with attribution.

---

## 👨‍💻 Author

Built as a B.Tech IT final year project demonstrating:
- **Firebase BaaS** architecture (Auth + Firestore + Hosting)
- **Real-time data** with `onSnapshot` listeners
- **Role-based access control** on both client and database level
- **Responsive dark-mode UI** without any CSS framework
- **Production patterns**: duplicate prevention, security rules, composite indexes, CSV export
