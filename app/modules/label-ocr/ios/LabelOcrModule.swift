import AVFoundation
import ExpoModulesCore

public class LabelOcrModule: Module {
  /// One photo at a time: two 10 MP photos in memory at once is too much for an iPhone 11.
  private static let queue = DispatchQueue(label: "com.nutriscan.label-ocr", qos: .userInitiated)

  /// Readings are numbered by the caller, so one that is still waiting in the queue can be cancelled too.
  private let lock = NSLock()
  private var cancelledUpTo = 0

  public func definition() -> ModuleDefinition {
    Name("LabelOcr")

    // The camera and the photo picker leave a copy of every photo in the cache. Nothing uses them after a restart, and
    // "photos you do not save are not kept" has to be true on disk as well.
    OnCreate {
      Self.removeOldPhotos()
    }

    Function("cancelReading") { (upTo: Int) in
      self.lock.withLock { self.cancelledUpTo = max(self.cancelledUpTo, upTo) }
    }

    Function("forgetPhoto") { (url: URL) in
      Self.removePhoto(url)
    }

    Function("keepOutOfBackup") { (url: URL) -> Bool in
      var folder = url
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      return (try? folder.setResourceValues(values)) != nil
    }

    AsyncFunction("readBarcode") { (url: URL) -> String? in try LabelReader.readBarcode(url: url) }
      .runOnQueue(Self.queue)

    AsyncFunction("readLabel") { (url: URL, number: Int) -> [String: Any] in
      let reading = try LabelReader.read(url: url) { self.lock.withLock { self.cancelledUpTo >= number } }
      return Self.answer(reading)
    }
    .runOnQueue(Self.queue)

    AsyncFunction("copies") { (url: URL, side: Int, share: Double, quality: Double) -> [String: Any] in
      let made = try LabelReader.copies(url: url, side: side, share: share, quality: quality)
      return ["jpegs": made.jpegs.map { $0.base64EncodedString() }, "width": made.width, "height": made.height]
    }
    .runOnQueue(Self.queue)

    AsyncFunction("aimCamera") { (close: Bool) -> Bool in
      guard let (_, device) = await Self.camera() else { return false }
      try CameraFocus.aim(device, close: close)
      return true
    }

    // `x` and `y` are parts of the picture as it is seen on the screen.
    AsyncFunction("focusCamera") { (x: Double, y: Double) -> Bool in
      guard let (preview, device) = await Self.camera() else { return false }
      let point = await MainActor.run {
        preview.captureDevicePointConverted(fromLayerPoint: CGPoint(x: x * preview.bounds.width, y: y * preview.bounds.height))
      }
      try CameraFocus.focus(device, at: point)
      return true
    }

    AsyncFunction("settleCamera") { (patienceMs: Int) -> [String: Bool]? in
      guard let (_, device) = await Self.camera() else { return nil }
      let settled = await CameraFocus.settle(device, patience: Double(patienceMs) / 1000)
      return ["settled": settled, "nearest": device.lensPosition <= CameraFocus.nearEnd]
    }

    AsyncFunction("readQuick") { (url: URL) -> [String: Any] in Self.answer(try LabelReader.readQuick(url: url)) }
      .runOnQueue(Self.queue)
  }

  @MainActor
  private static func camera() -> (AVCaptureVideoPreviewLayer, AVCaptureDevice)? {
    guard let preview = CameraFocus.preview(), let device = CameraFocus.device(of: preview) else { return nil }
    return (preview, device)
  }

  private static func answer(_ reading: LabelReading) -> [String: Any] {
    [
      "width": reading.width,
      "height": reading.height,
      "wholeMs": reading.wholeMs,
      "tilesMs": reading.tilesMs,
      "unread": reading.unread.map(box),
      "lines": reading.lines.map { line in
        [
          "text": line.text,
          "confidence": line.confidence,
          "box": box(line.box),
          "words": line.words.map { ["text": $0.text, "box": box($0.box)] as [String: Any] },
        ] as [String: Any]
      },
    ]
  }

  private static var photoFolders: [URL] {
    let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)
    return cache.flatMap { [$0.appendingPathComponent("Camera"), $0.appendingPathComponent("ImagePicker")] }
  }

  private static func removeOldPhotos() {
    for folder in photoFolders { try? FileManager.default.removeItem(at: folder) }
  }

  /// Only the copies this app made; never a file from somewhere else.
  private static func removePhoto(_ url: URL) {
    let folder = url.standardizedFileURL.resolvingSymlinksInPath().deletingLastPathComponent().path
    guard photoFolders.contains(where: { $0.resolvingSymlinksInPath().path == folder }) else { return }
    try? FileManager.default.removeItem(at: url)
  }

  private static func box(_ rect: CGRect) -> [String: Double] {
    ["x": rect.minX, "y": rect.minY, "width": rect.width, "height": rect.height]
  }
}
