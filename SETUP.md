# 🚀 Firebase Setup Guide – Smart Attendance System

## Step 1: Create a Firebase Project

1. Go to [https://console.firebase.google.com](https://console.firebase.google.com)
2. Click **"Add project"** → Enter project name (e.g., `smart-attendance`)
3. Disable Google Analytics (optional) → Click **Create project**

---

## Step 2: Enable Firebase Authentication

1. In the Firebase Console, click **Authentication** in the left sidebar
2. Click **"Get started"**
3. Under **Sign-in method**, enable **Email/Password**
4. Click **Save**

---

## Step 3: Create Firestore Database

1. Click **Firestore Database** in the left sidebar
2. Click **"Create database"**
3. Choose **"Start in test mode"** (for development)
   > ⚠️ For production, use the security rules below
4. Choose a database location (e.g., `asia-south1` for India) → Click **Enable**

---

## Step 4: Configure Firestore Security Rules

In the Firebase Console → Firestore → **Rules** tab, paste:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // Helper: check if caller is an admin
    function isAdmin() {
      return request.auth != null &&
        get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'admin';
    }

    // Users: own profile rw; admins can read all
    match /users/{userId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
      allow read: if isAdmin();
    }

    // Attendance: students rw own records; admins full access
    match /attendance/{recordId} {
      allow read, write: if request.auth != null &&
        request.auth.uid == resource.data.userId;
      allow create: if request.auth != null &&
        request.auth.uid == request.resource.data.userId;
      allow read, write, create, delete: if isAdmin();
    }

    // Session control: all authenticated users read; only admins write
    match /settings/{docId} {
      allow read: if request.auth != null;
      allow write: if isAdmin();
    }
  }
}
```

Click **Publish**.

---

## Step 5: Get Your Firebase Config Keys

1. In Firebase Console → click the ⚙️ gear icon → **Project settings**
2. Scroll down to **"Your apps"** section
3. Click **"</> Web"** (Add a web app) → Enter app name → Click **Register app**
4. Copy the config object shown:

```js
const firebaseConfig = {
  apiKey:            "...",
  authDomain:        "...",
  projectId:         "...",
  storageBucket:     "...",
  messagingSenderId: "...",
  appId:             "..."
};
```

5. Open `firebase-config.js` in this project and **replace** the placeholder values with your actual config.

---

## Step 6: Run the Project

Since this project uses ES Modules (`type="module"`), you **must serve it over HTTP**, not open the HTML file directly.

### Option A – VS Code Live Server (Recommended)
1. Install the **Live Server** extension in VS Code
2. Right-click `index.html` → **"Open with Live Server"**
3. Browser opens at `http://127.0.0.1:5500`

### Option B – Python HTTP Server
```bash
# Navigate to project folder:
cd smart-attendance-firebase

# Python 3:
python -m http.server 8080

# Then open: http://localhost:8080
```

### Option C – Node.js serve
```bash
npx serve .
# Then open the URL shown in terminal
```

---

## Step 7: Test the Application

### 🎓 Student Flow
1. Open `http://localhost:PORT/login.html`
2. Click **Sign Up** → Select **Student** role
3. Fill in name, email, password → Create account
4. You are redirected to **Student Dashboard**
5. Click the round **"Mark Present"** button
6. Try clicking again → Should show "Already marked" message
7. Check the **Attendance History** table and stats

### 🛡️ Admin Flow
1. Go to `login.html` → Sign Up → Select **Admin** role
2. Enter passcode: `admin123` (change this in `auth.js` for production)
3. You are redirected to **Admin Dashboard**
4. View real-time attendance records
5. Use the **Search** box and **Date filter**
6. Switch to **Students** tab to see per-student analytics

---

## Firestore Database Structure

```
Firestore
├── users/                     (collection)
│   └── {userId}/              (document)
│       ├── uid:       string
│       ├── name:      string
│       ├── email:     string
│       ├── role:      "student" | "admin"
│       └── createdAt: ISO timestamp
│
└── attendance/                (collection)
    └── {autoId}/              (document)
        ├── userId:    string  (ref to users)
        ├── userName:  string
        ├── userEmail: string
        ├── date:      "YYYY-MM-DD"
        ├── status:    "Present"
        └── timestamp: Firestore Timestamp
```

---

## Architecture Explanation (Viva)

### Cloud Model: BaaS (Backend-as-a-Service)
Firebase is a **BaaS** provided by Google. It abstracts away the need for a traditional server, giving you:
- **Authentication** (user management)
- **Firestore** (NoSQL database with real-time sync)
- **Cloud hosting** included

### Why Firebase?
| Feature | Benefit |
|---------|---------|
| No server needed | Faster dev, zero DevOps |
| Real-time listeners | `onSnapshot` gives instant UI updates |
| Scalable | Handles thousands of concurrent users |
| Secure | Built-in rules engine |
| Free tier | Generous Spark plan for student projects |

### Real-World Use Case
Universities and colleges can deploy this system to:
- Track daily lecture attendance
- Generate attendance reports automatically
- Alert students when below 75% threshold
- Allow faculty (admins) to monitor attendance in real time

### Data Flow
```
Student clicks "Mark Present"
       │
       ▼
JavaScript validates duplicate (Firestore query)
       │
       ▼
addDoc() → Firestore /attendance collection
       │
       ▼
onSnapshot() fires on Admin Dashboard
       │
       ▼
Admin UI updates in real-time (no refresh needed)
```

---

## Project Structure

```
smart-attendance-firebase/
├── index.html          ← Root redirect (checks auth state)
├── login.html          ← Login / Sign Up page
├── student.html        ← Student dashboard
├── admin.html          ← Admin dashboard
├── firebase-config.js  ← Firebase SDK init (add your keys here)
├── css/
│   └── style.css       ← Full design system (dark mode, variables)
└── js/
    ├── auth.js         ← Login, signup, role selection
    ├── student.js      ← Mark attendance, history, stats
    └── admin.js        ← Real-time records, filters, analytics
```
