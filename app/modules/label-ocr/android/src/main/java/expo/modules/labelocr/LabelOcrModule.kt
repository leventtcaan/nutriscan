package expo.modules.labelocr

import android.net.Uri
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.concurrent.CancellationException
import java.util.concurrent.Executors

// Android's Linux File implementation resolves symbolic links; host tests supply their OS's real-path operation.
internal fun androidPhotoFiles(cache: File) = PhotoFiles(cache) { it.canonicalFile }

class LabelOcrModule : Module() {
  companion object {
    // Shared between module instances so reloading JS never decodes two large photos concurrently.
    private val worker = Executors.newSingleThreadExecutor()
  }

  private val requests = ReadingRequests<Promise>()

  override fun definition() = ModuleDefinition {
    Name("LabelOcr")

    OnCreate {
      val context = appContext.reactContext
      if (context != null) worker.execute { androidPhotoFiles(context.cacheDir).removeOldPhotos() }
    }

    Function("cancelReading") { upTo: Int ->
      requests.cancel(upTo).forEach { it.reject("ERR_READING_CANCELLED", "Reading cancelled.", null) }
    }

    Function("forgetPhoto") { photoUri: String ->
      val context = appContext.reactContext
      val uri = Uri.parse(photoUri)
      if (context != null && uri.scheme == "file" && uri.path != null) {
        androidPhotoFiles(context.cacheDir).forget(File(uri.path!!))
      }
    }

    AsyncFunction("readLabel") { photoUri: String, number: Int, promise: Promise ->
      val context = appContext.reactContext
      if (context == null) {
        promise.reject("ERR_READING_UNAVAILABLE", "Label reading is unavailable.", null)
      } else if (!requests.add(number, promise)) {
        promise.reject("ERR_READING_CANCELLED", "Reading cancelled.", null)
      } else {
        worker.execute {
          try {
            val reading = LabelReader.read(context.contentResolver, Uri.parse(photoUri)) {
              requests.isCancelled(number)
            }
            val result = reading.asMap()
            requests.finish(number)?.resolve(result)
          } catch (_: CancellationException) {
            requests.finish(number)?.reject("ERR_READING_CANCELLED", "Reading cancelled.", null)
          } catch (_: OutOfMemoryError) {
            requests.finish(number)?.reject("ERR_READING_MEMORY", "Not enough memory to read photo.", null)
          } catch (_: Exception) {
            // No URI, recognized text, or provider exception is logged or exposed in the rejection.
            requests.finish(number)?.reject("ERR_READING_FAILED", "Cannot read photo.", null)
          }
        }
      }
    }

    OnDestroy {
      requests.close().forEach { it.reject("ERR_READING_CANCELLED", "Reading cancelled.", null) }
    }
  }
}
