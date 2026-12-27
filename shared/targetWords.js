export const MIN_TARGET_WORDS = 40
export const MAX_TARGET_WORDS = 300
// Ориентир для порции, которую можно прочитать за минуту-две.
export const DEFAULT_TARGET_WORDS = 120

function clamp(value) {
  return Math.min(MAX_TARGET_WORDS, Math.max(MIN_TARGET_WORDS, value))
}

export class TargetWords {
  constructor(value) {
    this.value = value
    Object.freeze(this)
  }

  static default() {
    return new TargetWords(DEFAULT_TARGET_WORDS)
  }

  // Полученное значение формы сохраняем до изменения степпером.
  static fromFormValue(value) {
    return new TargetWords(value)
  }

  static fromServerInput(value, fallback = DEFAULT_TARGET_WORDS) {
    const number = Math.round(Number(value))
    return new TargetWords(Number.isFinite(number) ? clamp(number) : fallback)
  }

  changeBy(delta) {
    return new TargetWords(clamp(this.value + delta))
  }

  toNumber() {
    return this.value
  }
}
