import ExpoModulesCore

public class LabelOcrModule: Module {
  /// One photo at a time: two 10 MP photos in memory at once is too much for an iPhone 11.
  private static let queue = DispatchQueue(label: "com.nutriscan.label-ocr", qos: .userInitiated)

  /// Every reading takes a number; cancelling makes all numbers up to now invalid.
  private let lock = NSLock()
  private var started = 0
  private var cancelledUpTo = 0

  public func definition() -> ModuleDefinition {
    Name("LabelOcr")

    // The camera and the photo picker leave a copy of every photo in the cache. Nothing uses them after a restart, and
    // "photos you do not save are not kept" has to be true on disk as well.
    OnCreate {
      Self.removeOldPhotos()
    }

    Function("cancelReading") {
      self.lock.withLock { self.cancelledUpTo = self.started }
    }

    AsyncFunction("readLabel") { (url: URL) -> [String: Any] in
      let number = self.lock.withLock { () -> Int in
        self.started += 1
        return self.started
      }
      let reading = try LabelReader.read(url: url) { self.lock.withLock { self.cancelledUpTo >= number } }
      return [
        "width": reading.width,
        "height": reading.height,
        "wholeMs": reading.wholeMs,
        "tilesMs": reading.tilesMs,
        "unread": reading.unread.map(Self.box),
        "lines": reading.lines.map { line in
          [
            "text": line.text,
            "confidence": line.confidence,
            "box": Self.box(line.box),
            "words": line.words.map { ["text": $0.text, "box": Self.box($0.box)] as [String: Any] },
          ] as [String: Any]
        },
      ]
    }
    .runOnQueue(Self.queue)
  }

  private static func removeOldPhotos() {
    guard let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else { return }
    for folder in ["Camera", "ImagePicker"] {
      try? FileManager.default.removeItem(at: cache.appendingPathComponent(folder))
    }
  }

  private static func box(_ rect: CGRect) -> [String: Double] {
    ["x": rect.minX, "y": rect.minY, "width": rect.width, "height": rect.height]
  }
}
