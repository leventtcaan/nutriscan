import Foundation

// Reads photos on a Mac with the same code as the phone and prints one JSON object per photo.
for path in CommandLine.arguments.dropFirst() {
  let reading = try LabelReader.read(url: URL(fileURLWithPath: path))
  func box(_ rect: CGRect) -> [String: Double] {
    func round4(_ value: CGFloat) -> Double { (Double(value) * 10000).rounded() / 10000 }
    return ["x": round4(rect.minX), "y": round4(rect.minY), "width": round4(rect.width), "height": round4(rect.height)]
  }
  let object: [String: Any] = [
    "file": (path as NSString).lastPathComponent, "width": reading.width, "height": reading.height,
    "wholeMs": reading.wholeMs, "tilesMs": reading.tilesMs, "unread": reading.unread.map(box),
    "lines": reading.lines.map { line in
      ["text": line.text, "confidence": line.confidence, "box": box(line.box),
       "words": line.words.map { ["text": $0.text, "box": box($0.box)] as [String: Any] }] as [String: Any]
    },
  ]
  let data = try JSONSerialization.data(withJSONObject: object, options: [.sortedKeys, .withoutEscapingSlashes])
  print(String(decoding: data, as: UTF8.self))
}
