package expo.modules.labelocr

import android.net.Uri
import android.os.Build
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.security.MessageDigest
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith

/** Explicit opt-in: records raw readings only. It never opens the human reference or calls the analysis service. */
@RunWith(AndroidJUnit4::class)
class BatchReadingTest {
  @Test fun recordWholeAndTiledReadings() {
    assumeTrue("Use -Pandroid.testInstrumentationRunnerArguments.measure=true for the batch.",
      InstrumentationRegistry.getArguments().getString("measure") == "true")
    val context = InstrumentationRegistry.getInstrumentation().context
    val output = File(context.filesDir, "mlkit-measurement").apply { mkdirs() }
    // Keep earlier runs intact; a run identifier is mandatory so no previous evidence is overwritten.
    val run = InstrumentationRegistry.getArguments().getString("runId") ?: error("runId is required.")
    require(run.matches(Regex("[A-Za-z0-9_-]+")))
    val directory = File(output, run)
    check(directory.mkdir()) { "Run already exists." }
    val metadata = mapOf(
      "manufacturer" to Build.MANUFACTURER, "model" to Build.MODEL, "androidRelease" to Build.VERSION.RELEASE,
      "androidApi" to Build.VERSION.SDK_INT, "fingerprint" to Build.FINGERPRINT, "hardware" to Build.HARDWARE,
      "mlkitVersion" to BuildConfig.MLKIT_VERSION, "unreadDetectionAvailable" to false,
      "maxPhotoSide" to ReadingGeometry.MAX_PHOTO_SIDE, "maxTileSide" to ReadingGeometry.MAX_TILE_SIDE,
      "tileOverlap" to 0.12, "packageName" to context.packageName, "startedAtMs" to System.currentTimeMillis(),
    )
    File(directory, "device.json").writeText(JSONObject(metadata).toString(2))
    for (number in 1..20) {
      val name = "resim_$number.${if (number == 1) "png" else "jpeg"}"
      val photo = File(context.cacheDir, "mlkit-batch-$name")
      try {
        context.assets.open(name).use { input -> photo.outputStream().use { input.copyTo(it) } }
        val digest = MessageDigest.getInstance("SHA-256").digest(photo.readBytes()).joinToString("") { "%02x".format(it) }
        for ((mode, tiles) in listOf("whole" to false, "tiled" to true)) {
          val reading = LabelReader.read(context.contentResolver, Uri.fromFile(photo), includeTiles = tiles)
          val raw = reading.asMap() + mapOf("file" to name, "mode" to mode, "sha256" to digest)
          assertTrue(reading.width > 0 && reading.height > 0)
          assertEquals(false, raw["unreadDetectionAvailable"])
          for (line in reading.lines) for (word in line.words) {
            assertTrue(word.box.x >= 0 && word.box.y >= 0 && word.box.right <= 1.000001 && word.box.bottom <= 1.000001)
          }
          File(directory, "resim_${number}_$mode.json").writeText(JSONObject(raw).toString(2))
        }
      } finally { photo.delete() }
    }
    assertEquals(40, directory.listFiles()!!.count { it.name.startsWith("resim_") })
    File(directory, "complete.json").writeText(JSONObject(mapOf("readings" to 40, "finishedAtMs" to System.currentTimeMillis())).toString(2))
  }
}
