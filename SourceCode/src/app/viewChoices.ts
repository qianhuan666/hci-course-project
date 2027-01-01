export function readChoice<T extends string>(key: string, choices: readonly T[], fallback: T): T {
  try {
    const value = localStorage.getItem('campus-health.view.' + key)
    return choices.find((c) => c === value) ?? fallback
  } catch {
    return fallback
  }
}
export function writeChoice(key: string, value: string) {
  try {
    localStorage.setItem('campus-health.view.' + key, value)
  } catch {
    /* Settings still apply to the open page. */
  }
}
