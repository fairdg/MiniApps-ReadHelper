export function triggerLightHaptic() {
  window.Telegram?.WebApp?.HapticFeedback?.impactOccurred('light')
}
