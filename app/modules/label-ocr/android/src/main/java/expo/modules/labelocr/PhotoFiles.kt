package expo.modules.labelocr

import java.io.File
import java.io.IOException

/** Only direct files under this app's Camera/ImagePicker cache. Resolve links with the platform's realpath operation. */
class PhotoFiles(private val cache: File, private val realFile: (File) -> File) {
  private fun folders(): List<File> {
    val root = realFile(cache)
    return listOf("Camera", "ImagePicker").mapNotNull { name ->
      try {
        val folder = realFile(File(cache, name))
        if (folder.parentFile == root && folder.name == name) folder else null
      } catch (_: IOException) { null }
    }
  }

  fun forget(photo: File) {
    try {
      val target = realFile(photo)
      if (target.isFile && folders().any { target.parentFile == it }) target.delete()
    } catch (_: IOException) { /* A missing cache file needs no recovery. */ }
  }

  fun removeOldPhotos() {
    try { folders().forEach { folder -> folder.listFiles()?.forEach(::forget) } }
    catch (_: IOException) { /* Cache cleanup must not prevent module creation. */ }
  }
}
