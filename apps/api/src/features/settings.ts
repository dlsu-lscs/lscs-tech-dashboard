/** The division's rules, in one place. SPEC.md explains why each one exists. */
export const RULES = {
  /** Raised from 3 to 5 for Term 2 of the 41st LSCS, so every team has a project. */
  activeProjects: 5,
  dueSoonDays: 3,
  extensionsPerTerm: 2,
  extensionMaxDays: 7,
  emergencyMaxDays: 14,
  reviewHours: 48,
  followUpDays: 3,
  notesStaleDays: 30,
  githubStaleHours: 3,
  /** How many issues outside any sprint to list. The full number is always shown. */
  unplannedShown: 20,
  /** Core position codes that count as a head. */
  headPositions: ['VP'],
  pingFromHour: 8,
  pingUntilHour: 21,
  updateReminderHour: 18,
  summaryHour: 9,
};
