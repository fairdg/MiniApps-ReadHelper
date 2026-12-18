export function clampNotificationsPerDay(value) {
  return Math.min(14, Math.max(1, value))
}
