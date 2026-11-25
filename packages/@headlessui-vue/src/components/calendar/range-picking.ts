import { computed, nextTick, ref, type Ref } from 'vue'
import type { DateRange, IsoDate } from './date'
import { rangeBetween, rangeKey } from './value'

/** Range mode's two picks: the Pending range between them, and the range the cells show. */
export function useRangePicking(options: {
  committed: Ref<DateRange | null>
  focusedDate: Ref<IsoDate>
}) {
  // The first pick of a Pending range, and the cell under the pointer while it's over a grid.
  let anchor = ref<IsoDate | null>(null)
  let hovered = ref<IsoDate | null>(null)
  // The key of the range this Calendar just committed, until its echo has had a chance to arrive.
  let commitKey: string | null = null

  return {
    anchor,
    hovered,
    /** The preview while pending, else the committed range. */
    displayedRange: computed(() => {
      if (anchor.value === null) return options.committed.value
      return rangeBetween(anchor.value, hovered.value ?? options.focusedDate.value)
    }),
    /** Drops a Pending range. Returns whether one was pending. */
    cancel() {
      if (anchor.value === null) return false
      anchor.value = null
      return true
    },
    /** The first pick sets the anchor and returns `null`; the second returns the range to commit. */
    pick(date: IsoDate): DateRange | null {
      if (anchor.value === null) {
        anchor.value = date
        return null
      }
      let range = rangeBetween(anchor.value, date)
      anchor.value = null
      // Only the immediate echo of this commit is ours: a parent that ignores it never echoes it.
      commitKey = rangeKey(range)
      nextTick(() => (commitKey = null))
      return range
    },
    /** Whether a value with `key` is the echo of the range this Calendar just committed. */
    isOwnCommit(key: string | null) {
      return key !== null && key === commitKey
    },
  }
}
