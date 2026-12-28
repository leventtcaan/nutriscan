package expo.modules.labelocr

import org.junit.Assert.*
import org.junit.Test

class ReadingRequestsTest {
  @Test fun cancelsRunningAndQueuedReadingsAndDiscardsTheirLateAnswers() {
    val requests = ReadingRequests<String>()
    assertTrue(requests.add(1, "running"))
    assertTrue(requests.add(2, "queued"))
    assertEquals(setOf("running", "queued"), requests.cancel(2).toSet())
    assertTrue(requests.isCancelled(1))
    assertTrue(requests.isCancelled(2))
    assertNull(requests.finish(1))
    assertNull(requests.finish(2))
    assertFalse(requests.add(2, "late queued call"))
    assertTrue(requests.add(3, "next"))
    assertEquals("next", requests.finish(3))
    assertNull(requests.finish(3))
  }

  @Test fun oldCancellationCannotResurrectAnAlreadyCancelledReading() {
    val requests = ReadingRequests<String>()
    requests.cancel(8)
    requests.cancel(2)
    assertTrue(requests.isCancelled(8))
    assertFalse(requests.isCancelled(9))
  }

  @Test fun destructionCancelsEverythingAndRefusesLaterWork() {
    val requests = ReadingRequests<String>()
    requests.add(1, "one")
    requests.add(2, "two")
    assertEquals(setOf("one", "two"), requests.close().toSet())
    assertNull(requests.finish(1))
    assertTrue(requests.isCancelled(99))
    assertFalse(requests.add(99, "after destruction"))
    assertTrue(requests.close().isEmpty())
  }
}
