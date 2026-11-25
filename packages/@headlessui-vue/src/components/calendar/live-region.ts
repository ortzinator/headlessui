import { h, ref } from 'vue'
import { Hidden } from '../../internal/hidden'

/** The Calendar's visually hidden `aria-live="polite"` region. */
export function useLiveRegion() {
  // Each announcement is a new node, so a screen reader reads it even when it repeats the last
  // one's text.
  let announcement = ref<{ text: string; id: number } | null>(null)

  return {
    announce(text: string) {
      announcement.value = { text, id: (announcement.value?.id ?? 0) + 1 }
    },
    render() {
      return h(Hidden, { 'aria-live': 'polite' }, () =>
        announcement.value
          ? h('span', { key: announcement.value.id }, announcement.value.text)
          : null
      )
    },
  }
}
