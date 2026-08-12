// ============================================================
// js/constants.js  –  Application Constants & Configurations
// ============================================================

export const ATTENDANCE_THRESHOLD = 75;

export const MAX_SEMESTER_LEAVE_DAYS = 15;

export const GRADE_SCALE = [
  { min: 90, grade: 'O',  label: 'Outstanding' },
  { min: 80, grade: 'A+', label: 'Excellent' },
  { min: 70, grade: 'A',  label: 'Very Good' },
  { min: 60, grade: 'B+', label: 'Good' },
  { min: 50, grade: 'B',  label: 'Above Average' },
  { min: 40, grade: 'C',  label: 'Average' },
  { min: 33, grade: 'D',  label: 'Pass' },
  { min: 0,  grade: 'F',  label: 'Fail' },
];

export const EXAM_TYPES = [
  'Mid-Term',
  'End-Term',
  'Quiz',
  'Assignment',
  'Practical'
];

export const PRIORITY_LEVELS = [
  { id: 'urgent',    label: '🚨 Urgent',    class: 'badge-danger' },
  { id: 'important', label: '⚠️ Important', class: 'badge-warning' },
  { id: 'info',      label: 'ℹ️ Info',      class: 'badge-primary' },
  { id: 'general',   label: '✅ General',   class: 'badge-secondary' }
];

export const LEAVE_TYPES = [
  'Medical',
  'Casual',
  'Academic / Duty',
  'Emergency'
];
