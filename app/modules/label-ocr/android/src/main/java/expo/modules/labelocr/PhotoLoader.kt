package expo.modules.labelocr

import android.content.ContentResolver
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ColorSpace
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.net.Uri
import android.os.Build
import androidx.exifinterface.media.ExifInterface
import java.io.IOException
import kotlin.math.max
import kotlin.math.roundToInt

data class UprightPhoto(val bitmap: Bitmap, val width: Int, val height: Int)

object PhotoLoader {
  fun load(resolver: ContentResolver, uri: Uri): UprightPhoto {
    require(uri.scheme == "file" || uri.scheme == "content") { "Only local photo URIs are supported." }
    fun stream() = resolver.openInputStream(uri) ?: throw IOException("Cannot open photo.")
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    stream().use { BitmapFactory.decodeStream(it, null, bounds) }
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw IOException("Cannot decode photo.")
    val orientation = stream().use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1) }
    val turned = orientation in 5..8
    val width = if (turned) bounds.outHeight else bounds.outWidth
    val height = if (turned) bounds.outWidth else bounds.outHeight
    if (Build.VERSION.SDK_INT >= 28) {
      // ImageDecoder subsamples while decoding and applies all EXIF transforms, including mirrored orientations.
      val bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(resolver, uri)) { decoder, info, _ ->
        val scale = minOf(1.0, ReadingGeometry.MAX_PHOTO_SIDE.toDouble() / max(info.size.width, info.size.height))
        decoder.setTargetSize(max(1, (info.size.width * scale).roundToInt()), max(1, (info.size.height * scale).roundToInt()))
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB))
      }
      return UprightPhoto(bitmap, width, height)
    }
    fun decode(sample: Int): UprightPhoto {
      val options = BitmapFactory.Options().apply { inSampleSize = sample; inPreferredConfig = Bitmap.Config.ARGB_8888 }
      val decoded = stream().use { BitmapFactory.decodeStream(it, null, options) } ?: throw IOException("Cannot decode photo.")
      try {
        val scale = minOf(1f, ReadingGeometry.MAX_PHOTO_SIDE.toFloat() / max(decoded.width, decoded.height))
        val matrix = orientationMatrix(orientation).apply { postScale(scale, scale) }
        val upright = Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
        if (upright !== decoded) decoded.recycle()
        return UprightPhoto(upright, width, height)
      } catch (error: Throwable) {
        decoded.recycle()
        throw error
      }
    }
    val sample = ReadingGeometry.sampleSize(bounds.outWidth, bounds.outHeight)
    // Older Android versions hold the decoded and the upright bitmap at once; a phone without room for both reads a smaller one.
    return try { decode(sample) } catch (_: OutOfMemoryError) { decode(sample * 2) }
  }

  internal fun orientationMatrix(orientation: Int) = Matrix().apply {
    when (orientation) {
      2 -> setScale(-1f, 1f)
      3 -> setRotate(180f)
      4 -> setScale(1f, -1f)
      5 -> { setRotate(90f); postScale(-1f, 1f) }
      6 -> setRotate(90f)
      7 -> { setRotate(-90f); postScale(-1f, 1f) }
      8 -> setRotate(-90f)
    }
  }
}
