package expo.modules.labelocr

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.net.Uri
import android.system.Os
import androidx.exifinterface.media.ExifInterface
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.util.concurrent.CancellationException
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class PhotoLoaderTest {
  private val context get() = InstrumentationRegistry.getInstrumentation().context
  private val colors = listOf(Color.RED, Color.GREEN, Color.BLUE, Color.YELLOW)
  private val expected = listOf(
    listOf(0, 1, 2, 3), listOf(1, 0, 3, 2), listOf(3, 2, 1, 0), listOf(2, 3, 0, 1),
    listOf(0, 2, 1, 3), listOf(2, 0, 3, 1), listOf(3, 1, 2, 0), listOf(1, 3, 0, 2),
  )

  private fun quadrants(): Bitmap = Bitmap.createBitmap(80, 40, Bitmap.Config.ARGB_8888).also { bitmap ->
    val canvas = Canvas(bitmap)
    for (i in 0..3) {
      val x = (i % 2) * 40f
      val y = (i / 2) * 20f
      canvas.drawRect(x, y, x + 40f, y + 20f, Paint().apply { color = colors[i] })
    }
  }

  private fun corners(bitmap: Bitmap): List<Int> = listOf(0.25 to 0.25, 0.75 to 0.25, 0.25 to 0.75, 0.75 to 0.75).map { (x, y) ->
    val value = bitmap.getPixel((bitmap.width * x).toInt(), (bitmap.height * y).toInt())
    colors.indices.minBy { index ->
      val color = colors[index]
      kotlin.math.abs(Color.red(value) - Color.red(color)) + kotlin.math.abs(Color.green(value) - Color.green(color)) +
        kotlin.math.abs(Color.blue(value) - Color.blue(color))
    }
  }

  @Test fun appliesAllEightExifOrientationsWithUprightDimensions() {
    for (orientation in 1..8) {
      val file = File.createTempFile("orientation-", ".jpg", context.cacheDir)
      val source = quadrants()
      try {
        file.outputStream().use { assertTrue(source.compress(Bitmap.CompressFormat.JPEG, 100, it)) }
        ExifInterface(file).apply { setAttribute(ExifInterface.TAG_ORIENTATION, orientation.toString()); saveAttributes() }
        val photo = PhotoLoader.load(context.contentResolver, Uri.fromFile(file))
        try {
          assertEquals(if (orientation >= 5) 40 else 80, photo.width)
          assertEquals(if (orientation >= 5) 80 else 40, photo.height)
          assertEquals(expected[orientation - 1], corners(photo.bitmap))
        } finally { photo.bitmap.recycle() }
        // Exercise the API 23–27 transform as well, even when the device uses ImageDecoder.
        val transformed = Bitmap.createBitmap(source, 0, 0, 80, 40, PhotoLoader.orientationMatrix(orientation), true)
        try { assertEquals(expected[orientation - 1], corners(transformed)) }
        finally { if (transformed !== source) transformed.recycle() }
      } finally { source.recycle(); file.delete() }
    }
  }

  @Test fun boundsTheDecodeAndRetainsOriginalPhotoDimensions() {
    val file = File.createTempFile("large-", ".png", context.cacheDir)
    val source = Bitmap.createBitmap(4000, 16, Bitmap.Config.ARGB_8888)
    try {
      file.outputStream().use { source.compress(Bitmap.CompressFormat.PNG, 100, it) }
      val photo = PhotoLoader.load(context.contentResolver, Uri.fromFile(file))
      try {
        assertEquals(4000, photo.width)
        assertEquals(16, photo.height)
        assertTrue(maxOf(photo.bitmap.width, photo.bitmap.height) <= 3600)
      } finally { photo.bitmap.recycle() }
    } finally { source.recycle(); file.delete() }
  }

  @Test fun cancelsBeforeOpeningAPhoto() {
    try {
      LabelReader.read(context.contentResolver, Uri.parse("file:///not-a-photo"), isCancelled = { true })
      fail("Cancelled reads must reject.")
    } catch (_: CancellationException) { }
  }

  @Test fun cacheCleanupRejectsLinksWithTheActualAndroidPathResolver() {
    val root = File.createTempFile("photo-files-", "", context.cacheDir).apply { delete(); mkdir() }
    val cache = File(root, "cache").apply { mkdir() }
    val outside = File(root, "outside").apply { mkdir() }
    val link = File(cache, "Camera")
    val keep = File(outside, "keep.jpg").apply { writeText("test photo") }
    try {
      Os.symlink(outside.absolutePath, link.absolutePath)
      val files = androidPhotoFiles(cache)
      files.forget(File(link, "keep.jpg"))
      files.removeOldPhotos()
      assertTrue(keep.exists())
    } finally { link.delete(); root.deleteRecursively() }
  }
}
