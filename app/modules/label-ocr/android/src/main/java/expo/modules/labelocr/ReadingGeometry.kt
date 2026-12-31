package expo.modules.labelocr

import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/** Fractions of an upright image, origin at its top left. No Android dependency: tested on the JVM. */
data class OcrBox(val x: Double, val y: Double, val width: Double, val height: Double) {
  val right get() = x + width
  val bottom get() = y + height
  val midX get() = x + width / 2
  val midY get() = y + height / 2

  fun shareCoveredBy(other: OcrBox): Double {
    if (width <= 0 || height <= 0) return 0.0
    return max(0.0, min(right, other.right) - max(x, other.x)) *
      max(0.0, min(bottom, other.bottom) - max(y, other.y)) / (width * height)
  }

  fun union(other: OcrBox): OcrBox {
    val left = min(x, other.x)
    val top = min(y, other.y)
    return OcrBox(left, top, max(right, other.right) - left, max(bottom, other.bottom) - top)
  }

  fun asMap() = mapOf("x" to x, "y" to y, "width" to width, "height" to height)
}

data class OcrWord(val text: String, val box: OcrBox)

data class OcrLine(val words: List<OcrWord>, val confidence: Double) {
  init { require(words.isNotEmpty()) }
  val text get() = words.joinToString(" ") { it.text }
  val box get() = words.drop(1).fold(words.first().box) { all, word -> all.union(word.box) }
  fun asMap(): Map<String, Any> = mapOf(
    "text" to text, "confidence" to confidence, "box" to box.asMap(),
    "words" to words.map { mapOf("text" to it.text, "box" to it.box.asMap()) },
  )
}

data class OcrTile(
  val left: Int, val top: Int, val right: Int, val bottom: Int,
  val photoWidth: Int, val photoHeight: Int,
) {
  val width get() = right - left
  val height get() = bottom - top
  fun toPhoto(box: OcrBox) = OcrBox(
    (left + box.x * width) / photoWidth, (top + box.y * height) / photoHeight,
    box.width * width / photoWidth, box.height * height / photoHeight,
  )

  fun cuts(box: OcrBox): Boolean {
    val margin = 0.004
    return (box.x < margin && left > 0) || (box.right > 1 - margin && right < photoWidth - 1) ||
      (box.y < margin && top > 0) || (box.bottom > 1 - margin && bottom < photoHeight - 1)
  }
}

/** Same tile/word merge method as the Apple reader; never fixes spelling or invents a word. */
object ReadingGeometry {
  const val MAX_PHOTO_SIDE = 3600
  const val MAX_TILE_SIDE = 3000
  private const val TILE_OVERLAP = 0.12

  fun tiles(width: Int, height: Int): List<OcrTile> {
    require(width > 0 && height > 0)
    val columns = if (width >= height) 3 else 2
    val rows = if (width >= height) 2 else 3
    fun spans(length: Int, count: Int): List<Pair<Int, Int>> {
      val size = length / (count - (count - 1) * TILE_OVERLAP)
      return (0 until count).map {
        val start = it * size * (1 - TILE_OVERLAP)
        floor(start).toInt() to min(length, ceil(start + size).toInt())
      }
    }
    return spans(height, rows).flatMap { (top, bottom) ->
      spans(width, columns).map { (left, right) -> OcrTile(left, top, right, bottom, width, height) }
    }
  }

  /** The power of two a decoder may shrink by and still give the size we read; the rest is scaled afterwards. */
  fun sampleSize(width: Int, height: Int): Int {
    var sample = 1
    while (max(width, height) / (sample * 2) >= MAX_PHOTO_SIDE) sample *= 2
    return sample
  }

  /** A word that was read is never dropped: without a place of its own it stands at the place of its line. */
  fun line(words: List<Pair<String, OcrBox?>>, place: OcrBox, confidence: Double): OcrLine? {
    val read = words.filter { (text) -> text.isNotBlank() }.map { (text, box) -> OcrWord(text, box ?: place) }
    return if (read.isEmpty()) null else OcrLine(read, if (confidence.isFinite()) confidence.coerceIn(0.0, 1.0) else 0.0)
  }

  fun uncovered(line: OcrLine, tile: OcrTile, known: List<OcrWord>): List<OcrLine> {
    val runs = mutableListOf<List<OcrWord>>()
    var run = mutableListOf<OcrWord>()
    for (word in line.words) {
      val box = tile.toPhoto(word.box)
      val covered = known.sumOf { box.shareCoveredBy(it.box) } > 0.4
      if (covered || tile.cuts(word.box)) {
        if (run.isNotEmpty()) { runs.add(run); run = mutableListOf() }
      } else {
        run.add(OcrWord(word.text, box))
      }
    }
    if (run.isNotEmpty()) runs.add(run)
    return runs.map { OcrLine(it, line.confidence) }
  }

  private fun sameRow(a: OcrBox, b: OcrBox): Boolean =
    min(a.bottom, b.bottom) - max(a.y, b.y) > 0.5 * min(a.height, b.height)

  fun joinFragments(fragments: List<OcrLine>): List<OcrLine> {
    val joined = mutableListOf<OcrLine>()
    for (piece in fragments.sortedBy { it.box.x }) {
      val first = piece.words.first().box
      val match = joined.indexOfFirst {
        val last = it.words.last().box
        sameRow(last, first) && first.x > last.midX && first.x - last.right < 2 * max(last.height, first.height)
      }
      if (match >= 0) joined[match] = OcrLine(joined[match].words + piece.words, min(joined[match].confidence, piece.confidence))
      else joined.add(piece)
    }
    return joined.sortedBy { it.box.y }
  }

  private fun gap(a: OcrBox, b: OcrBox) = max(0.0, max(a.x, b.x) - min(a.right, b.right))

  /** True when `line` is printed under `upper`, at the same horizontal place. */
  private fun isUnder(line: OcrLine, upper: OcrLine): Boolean {
    val near = upper.words.minBy { gap(it.box, line.box) }.box
    val mine = line.words.minBy { gap(it.box, near) }.box
    return !sameRow(near, mine) && gap(near, line.box) == 0.0 && near.midY < mine.midY
  }

  /**
   * ML Kit gives block after block, and a line can come before the one printed above it. Such a line moves up; the rest stays
   * as it came, so columns side by side are not mixed. "Eser miktarda süt," read after its "içerebilir." warns of nothing.
   */
  fun inReadingOrder(lines: List<OcrLine>): List<OcrLine> {
    val ordered = mutableListOf<OcrLine>()
    for (line in lines) {
      val next = ordered.indexOfFirst { isUnder(it, line) }
      ordered.add(if (next >= 0) next else ordered.size, line)
    }
    return ordered
  }

  fun insert(line: OcrLine, lines: MutableList<OcrLine>) {
    var position = 0
    for ((index, other) in lines.withIndex()) {
      val near = other.words.minBy { gap(it.box, line.box) }.box
      val mine = line.words.minBy { gap(it.box, near) }.box
      val before = if (sameRow(near, mine)) near.midX < mine.midX else gap(near, line.box) == 0.0 && near.midY < mine.midY
      if (before) position = index + 1
    }
    lines.add(position, line)
  }
}
