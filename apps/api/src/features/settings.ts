/** The division's rules, in one place. SPEC.md explains why each one exists. */
export const RULES = {
  /** Raised from 3 to 5 for Term 2 of the 41st LSCS, so every team has a project. */
  activeProjects: 5,
  dueSoonDays: 3,
  extensionsPerTerm: 2,
  extensionMaxDays: 7,
  emergencyMaxDays: 14,
  /** From this many in a term, someone checks in privately about their workload. */
  emergenciesBeforeCheckIn: 2,
  reviewHours: 48,
  followUpDays: 3,
  /** A problem goes to the team's own lead first, then to their head, then the division head. */
  headAfterDays: 2,
  divisionHeadAfterDays: 4,
  /** Something has to be planned by the end of a sprint's second day. */
  planWithinDays: 2,
  quietDays: 7,
  notesStaleDays: 30,
  githubStaleHours: 3,
  /** How many issues outside any sprint to list. The full number is always shown. */
  unplannedShown: 20,
  pingFromHour: 8,
  pingUntilHour: 21,
  updateReminderHour: 18,
  summaryHour: 9,
};
