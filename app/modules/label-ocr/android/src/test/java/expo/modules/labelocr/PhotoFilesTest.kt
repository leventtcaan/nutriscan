package expo.modules.labelocr

import java.io.File
import java.nio.file.Files
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class PhotoFilesTest {
  @get:Rule val temporary = TemporaryFolder()

  // Match Android's Linux canonical paths: File.canonicalFile does not follow directory links on every Windows JDK.
  private fun files(cache: File) = PhotoFiles(cache) { it.toPath().toRealPath().toFile() }

  @Test fun forgetsOnlyDirectFilesInTheAppsOwnPhotoCache() {
    val cache = temporary.newFolder("cache")
    val camera = File(cache, "Camera").apply { mkdir() }
    val picker = File(cache, "ImagePicker").apply { mkdir() }
    val files = files(cache)
    val own = File(camera, "one.jpg").apply { writeText("photo") }
    val picked = File(picker, "two.jpg").apply { writeText("photo") }
    val outside = temporary.newFile("gallery.jpg")
    val unrelated = File(cache, "keep.jpg").apply { writeText("photo") }
    files.forget(own)
    files.forget(picked)
    files.forget(outside)
    files.forget(unrelated)
    files.forget(File(camera, "../../gallery.jpg"))
    assertFalse(own.exists())
    assertFalse(picked.exists())
    assertTrue(outside.exists())
    assertTrue(unrelated.exists())
    assertTrue(camera.isDirectory)
  }

  @Test fun doesNotFollowASymlinkOutOfTheCache() {
    val cache = temporary.newFolder("cache")
    val outside = temporary.newFolder("gallery")
    val photo = File(outside, "keep.jpg").apply { writeText("photo") }
    try {
      Files.createSymbolicLink(File(cache, "Camera").toPath(), outside.toPath())
    } catch (error: Exception) {
      org.junit.Assume.assumeNoException("Host does not permit symbolic links", error)
    }
    files(cache).forget(File(cache, "Camera/keep.jpg"))
    files(cache).removeOldPhotos()
    assertTrue(photo.exists())
  }

  @Test fun startupCleansOnlyThePhotoFolders() {
    val cache = temporary.newFolder("cache")
    val camera = File(cache, "Camera").apply { mkdir() }
    val own = File(camera, "old.jpg").apply { writeText("photo") }
    val keep = File(cache, "other.jpg").apply { writeText("data") }
    files(cache).removeOldPhotos()
    assertFalse(own.exists())
    assertTrue(keep.exists())
  }
}
