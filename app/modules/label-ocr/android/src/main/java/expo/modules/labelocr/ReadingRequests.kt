package expo.modules.labelocr

import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/** Tracks running and queued promises alike; a cancelled promise cannot be settled again by a late native result. */
class ReadingRequests<T> {
  private val cancelledUpTo = AtomicInteger(0)
  private val closed = AtomicBoolean(false)
  private val pending = mutableMapOf<Int, T>()

  fun isCancelled(number: Int) = closed.get() || cancelledUpTo.get() >= number

  @Synchronized fun add(number: Int, value: T): Boolean {
    if (isCancelled(number)) return false
    check(number !in pending)
    pending[number] = value
    return true
  }

  @Synchronized fun finish(number: Int): T? = pending.remove(number)

  @Synchronized fun cancel(upTo: Int): List<T> {
    cancelledUpTo.set(maxOf(cancelledUpTo.get(), upTo))
    return pending.keys.filter { it <= cancelledUpTo.get() }.mapNotNull { pending.remove(it) }
  }

  @Synchronized fun close(): List<T> {
    closed.set(true)
    return pending.values.toList().also { pending.clear() }
  }
}
