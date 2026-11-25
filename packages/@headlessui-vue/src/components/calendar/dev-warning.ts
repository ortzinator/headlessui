import { watch, type WatchSource } from 'vue'

declare let __DEV__: boolean

/**
 * In development, warns with each message `check` returns for the source's value, on setup and on
 * every change.
 */
export function useDevWarning<T>(
  source: WatchSource<T>,
  check: (value: T) => string | string[] | null
) {
  watch(
    source,
    (value) => {
      if (!__DEV__) return
      for (let message of ([] as string[]).concat(check(value) ?? [])) console.warn(message)
    },
    { immediate: true }
  )
}
