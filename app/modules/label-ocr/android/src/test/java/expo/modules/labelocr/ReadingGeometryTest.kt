package expo.modules.labelocr

import org.junit.Assert.*
import org.junit.Test

class ReadingGeometryTest {
  private fun word(text: String, x: Double, y: Double = 0.2, width: Double = 0.1) =
    OcrWord(text, OcrBox(x, y, width, 0.03))

  @Test fun tilesCoverBothOrientationsAndMapBackToThePhoto() {
    for ((width, height) in listOf(1800 to 900, 900 to 1800, 997 to 653)) {
      val tiles = ReadingGeometry.tiles(width, height)
      assertEquals(6, tiles.size)
      assertEquals(0, tiles.minOf { it.left })
      assertEquals(0, tiles.minOf { it.top })
      assertEquals(width, tiles.maxOf { it.right })
      assertEquals(height, tiles.maxOf { it.bottom })
      for (tile in tiles) {
        val box = tile.toPhoto(OcrBox(0.0, 0.0, 1.0, 1.0))
        assertEquals(tile.left.toDouble() / width, box.x, 1e-9)
        assertEquals(tile.bottom.toDouble() / height, box.bottom, 1e-9)
        assertTrue(box.x >= 0 && box.y >= 0 && box.right <= 1 && box.bottom <= 1)
      }
      // Every sampled point must be covered; adjacent tiles must overlap, not leave a gap.
      for (x in 0 until width step 37) for (y in 0 until height step 31) {
        assertTrue(tiles.any { x >= it.left && x < it.right && y >= it.top && y < it.bottom })
      }
      val firstRow = tiles.filter { it.top == 0 }.sortedBy { it.left }
      assertEquals(if (width >= height) 3 else 2, firstRow.size)
      assertEquals(0.12, (firstRow[0].right - firstRow[1].left).toDouble() / firstRow[0].width, 0.005)
    }
  }

  @Test fun cutsOnlyEdgesInsideThePhoto() {
    val tile = ReadingGeometry.tiles(1800, 900)[1]
    assertTrue(tile.cuts(OcrBox(0.0, 0.2, 0.1, 0.1)))
    assertTrue(tile.cuts(OcrBox(0.9, 0.2, 0.1, 0.1)))
    assertFalse(tile.cuts(OcrBox(0.2, 0.0, 0.1, 0.1)))
    assertFalse(ReadingGeometry.tiles(1800, 900)[0].cuts(OcrBox(0.0, 0.0, 0.1, 0.1)))
  }

  @Test fun keepsNewWordsWithoutDuplicatingCoveredWordsOrKeepingCutWords() {
    val tile = OcrTile(0, 0, 1000, 600, 1000, 1000)
    val found = OcrLine(listOf(word("Şeker", 0.1), word("Süt", 0.3), word("kesik", 0.5, y = 0.98)), 0.8)
    val known = listOf(OcrWord("Şeker", tile.toPhoto(found.words[0].box)))
    val added = ReadingGeometry.uncovered(found, tile, known)
    assertEquals(listOf("Süt"), added.map { it.text })
    assertEquals(0.12, added.single().box.y, 1e-9)
    assertEquals(0.8, added.single().confidence, 1e-9)
  }

  @Test fun joinsWarningFragmentsAndInsertsThemBeforeTheNextPrintedLine() {
    val pieces = listOf(
      OcrLine(listOf(word("süt", 0.33, 0.4), word("içerebilir.", 0.45, 0.4)), 0.7),
      OcrLine(listOf(word("Eser", 0.1, 0.4), word("miktarda", 0.21, 0.4)), 0.9),
    )
    val warning = ReadingGeometry.joinFragments(pieces).single()
    assertEquals("Eser miktarda süt içerebilir.", warning.text)
    assertEquals(0.7, warning.confidence, 1e-9)
    val whole = mutableListOf(
      OcrLine(listOf(word("İçindekiler:", 0.1, 0.3)), 0.95),
      OcrLine(listOf(word("Besin", 0.1, 0.5)), 0.95),
    )
    ReadingGeometry.insert(warning, whole)
    assertEquals(warning, whole[1])
  }

  @Test fun leavesIdenticalTextInAnotherPositionAlone() {
    val tile = OcrTile(0, 0, 1000, 1000, 1000, 1000)
    val found = OcrLine(listOf(word("süt", 0.1, 0.4)), 0.9)
    assertEquals(1, ReadingGeometry.uncovered(found, tile, listOf(word("süt", 0.1, 0.1))).size)
  }

  @Test fun readsLinesOfOneColumnFromTopToBottom() {
    // ML Kit gives block after block: on 10 of the 20 recorded photos a line came before one printed above it.
    val lines = listOf(
      OcrLine(listOf(word("ENERJİ", 0.1, 0.1)), 0.9),
      OcrLine(listOf(word("yumurta", 0.1, 0.5), word("içerebilir.", 0.25, 0.5)), 0.9),
      OcrLine(listOf(word("Eser", 0.1, 0.45), word("miktarda", 0.25, 0.45), word("süt,", 0.4, 0.45)), 0.9),
    )
    assertEquals(listOf("ENERJİ", "Eser miktarda süt,", "yumurta içerebilir."), ReadingGeometry.inReadingOrder(lines).map { it.text })
  }

  @Test fun keepsColumnsThatStandSideBySideApart() {
    val left = listOf(0.1, 0.2, 0.3).map { OcrLine(listOf(word("sol$it", 0.1, it)), 0.9) }
    val right = listOf(0.1, 0.2, 0.3).map { OcrLine(listOf(word("sağ$it", 0.6, it)), 0.9) }
    assertEquals(left + right, ReadingGeometry.inReadingOrder(left + right))
  }

  @Test fun keepsAWordWhoseOwnPlaceIsUnknownAtThePlaceOfItsLine() {
    val place = OcrBox(0.1, 0.4, 0.5, 0.03)
    val line = ReadingGeometry.line(listOf("Süt" to null, " " to place, "tozu" to OcrBox(0.3, 0.4, 0.1, 0.03)), place, 0.8)!!
    assertEquals("Süt tozu", line.text)
    assertEquals(place, line.words[0].box)
    assertNull(ReadingGeometry.line(listOf(" " to place), place, 0.8))
  }

  @Test fun anUnreadableConfidenceCountsAsNone() {
    val words = listOf("tuz" to OcrBox(0.1, 0.4, 0.1, 0.03))
    assertEquals(0.0, ReadingGeometry.line(words, words[0].second, Double.NaN)!!.confidence, 0.0)
    assertEquals(1.0, ReadingGeometry.line(words, words[0].second, 1.2)!!.confidence, 0.0)
  }

  @Test fun decodesAsLittleAsPossibleButNeverBelowTheSizeThatIsRead() {
    // A 12 MP photo must not shrink to 2000 pixels on the way: small print would be half as high as on newer phones.
    assertEquals(1, ReadingGeometry.sampleSize(4000, 3000))
    assertEquals(1, ReadingGeometry.sampleSize(3000, 4000))
    assertEquals(1, ReadingGeometry.sampleSize(1200, 1600))
    assertEquals(2, ReadingGeometry.sampleSize(8000, 6000))
    assertEquals(4, ReadingGeometry.sampleSize(16000, 100))
  }
}
