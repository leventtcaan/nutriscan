package expo.modules.labelocr

import android.content.ContentResolver
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.net.Uri
import android.os.SystemClock
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.TextRecognizer
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.util.concurrent.CancellationException
import kotlin.math.max
import kotlin.math.roundToInt

data class LabelReading(
  val width: Int, val height: Int, val lines: List<OcrLine>, val wholeMs: Long, val tilesMs: Long,
) {
  fun asMap(): Map<String, Any> = mapOf(
    "width" to width, "height" to height, "lines" to lines.map { it.asMap() },
    // ML Kit exposes recognized text only, not a separate detector of unread text regions.
    "unread" to emptyList<Any>(), "unreadDetectionAvailable" to false,
    "wholeMs" to wholeMs, "tilesMs" to tilesMs,
  )
}

/** Runs off the main thread. Only the upright photo and one enlarged tile are held at a time. */
object LabelReader {
  fun read(
    resolver: ContentResolver, uri: Uri, includeTiles: Boolean = true, isCancelled: () -> Boolean = { false },
  ): LabelReading {
    fun checkCancelled() { if (isCancelled()) throw CancellationException("Reading cancelled.") }
    checkCancelled()
    val started = SystemClock.elapsedRealtime()
    val photo = PhotoLoader.load(resolver, uri)
    try {
      checkCancelled()
      val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      try {
        val lines = ReadingGeometry.inReadingOrder(recognize(recognizer, photo.bitmap)).toMutableList()
        checkCancelled()
        val wholeDone = SystemClock.elapsedRealtime()
        if (includeTiles) {
          val added = mutableListOf<OcrLine>()
          for (tile in ReadingGeometry.tiles(photo.bitmap.width, photo.bitmap.height)) {
            checkCancelled()
            val enlarged = enlarge(photo.bitmap, tile)
            try {
              for (found in recognize(recognizer, enlarged)) {
                val known = (lines + added).flatMap { it.words }
                added.addAll(ReadingGeometry.uncovered(found, tile, known))
              }
              checkCancelled()
            } finally { enlarged.recycle() }
          }
          ReadingGeometry.joinFragments(added).forEach { ReadingGeometry.insert(it, lines) }
        }
        checkCancelled()
        return LabelReading(photo.width, photo.height, lines, wholeDone - started,
          if (includeTiles) SystemClock.elapsedRealtime() - wholeDone else 0L)
      } finally { recognizer.close() }
    } finally { photo.bitmap.recycle() }
  }

  private fun recognize(recognizer: TextRecognizer, bitmap: Bitmap): List<OcrLine> {
    // Await on our worker; the bitmap stays alive until ML Kit has finished reading it, even after cancellation.
    val text = Tasks.await(recognizer.process(InputImage.fromBitmap(bitmap, 0)))
    fun box(rect: Rect): OcrBox? {
      val left = rect.left.coerceIn(0, bitmap.width)
      val top = rect.top.coerceIn(0, bitmap.height)
      val right = rect.right.coerceIn(left, bitmap.width)
      val bottom = rect.bottom.coerceIn(top, bitmap.height)
      if (right == left || bottom == top) return null
      return OcrBox(left.toDouble() / bitmap.width, top.toDouble() / bitmap.height,
        (right - left).toDouble() / bitmap.width, (bottom - top).toDouble() / bitmap.height)
    }
    return text.textBlocks.flatMap { it.lines }.mapNotNull { line ->
      val words = line.elements.mapNotNull element@ { element ->
        val rect = element.boundingBox ?: return@element null
        val position = box(rect) ?: return@element null
        if (element.text.isBlank()) null else OcrWord(element.text, position)
      }
      if (words.isEmpty()) null else OcrLine(words,
        line.confidence.toDouble().let { if (it.isFinite()) it.coerceIn(0.0, 1.0) else 0.0 })
    }
  }

  private fun enlarge(photo: Bitmap, tile: OcrTile): Bitmap {
    val scale = minOf(2.0, ReadingGeometry.MAX_TILE_SIDE.toDouble() / max(tile.width, tile.height))
    val width = max(1, (tile.width * scale).roundToInt())
    val height = max(1, (tile.height * scale).roundToInt())
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    try {
      Canvas(bitmap).drawBitmap(photo, Rect(tile.left, tile.top, tile.right, tile.bottom),
        Rect(0, 0, width, height), Paint(Paint.FILTER_BITMAP_FLAG))
      return bitmap
    } catch (error: Throwable) { bitmap.recycle(); throw error }
  }
}
