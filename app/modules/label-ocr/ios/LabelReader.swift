import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers
import Vision

// Pure reading code: no Expo or UIKit, so it can also be run on a Mac against photos (see scripts/read-label.sh).
// All boxes are fractions of the upright photo, origin at the top left.

struct OcrWord {
  var text: String
  var box: CGRect
}

struct OcrLine {
  var words: [OcrWord]
  var confidence: Double
  var text: String { words.map(\.text).joined(separator: " ") }
  var box: CGRect { words.dropFirst().reduce(words[0].box) { $0.union($1.box) } }
}

struct LabelReading {
  var width: Int
  var height: Int
  var lines: [OcrLine]
  /// Places where text was detected but no word was read.
  var unread: [CGRect]
  var wholeMs: Int
  var tilesMs: Int
}

enum LabelReaderError: Error {
  case cannotOpenPhoto
  case cannotDraw
  case cancelled
}

enum LabelReader {
  /// Longest side kept in memory. A 12 MP photo becomes about 10 MP (roughly 40 MB decoded).
  static let maxPhotoSide = 3600
  static let quickPhotoSide = 1280
  /// Longest side of an enlarged tile; small photos get the full 2×, large ones less.
  static let maxTileSide: CGFloat = 3000
  static let tileOverlap: CGFloat = 0.12

  static func read(url: URL, isCancelled: () -> Bool = { false }) throws -> LabelReading {
    if isCancelled() { throw LabelReaderError.cancelled }
    let start = Date()
    let (image, width, height) = try load(url)
    var lines = try recognize(image)
    var detected = try detectText(image)
    let wholeDone = Date()

    // The whole-photo pass can silently skip a line. The tiles see the same text larger and fill those gaps.
    var added: [OcrLine] = []
    for tile in tiles(width: image.width, height: image.height) {
      if isCancelled() { throw LabelReaderError.cancelled }
      try autoreleasepool {
        let enlarged = try enlarge(image, tile)
        let known = (lines + added).flatMap(\.words)
        for found in try recognize(enlarged) {
          added += uncovered(found, tile: tile, known: known)
        }
        detected += try detectText(enlarged).map(tile.toPhoto)
      }
    }
    for line in joinFragments(added) { insert(line, into: &lines) }

    let words = lines.flatMap(\.words)
    let unread = detected.filter { region in !isRead(region, by: words) }
    return LabelReading(
      width: width, height: height, lines: lines, unread: unread,
      wholeMs: Int(wholeDone.timeIntervalSince(start) * 1000), tilesMs: Int(Date().timeIntervalSince(wholeDone) * 1000)
    )
  }

  /// The large words only, in a fraction of the time: enough to know a product by its front, not to read its ingredients.
  static func readQuick(url: URL) throws -> LabelReading {
    let start = Date()
    let (image, width, height) = try load(url, maxSide: quickPhotoSide)
    let lines = try recognize(image)
    return LabelReading(width: width, height: height, lines: lines, unread: [],
                        wholeMs: Int(Date().timeIntervalSince(start) * 1000), tilesMs: 0)
  }

  /// The code printed on a food pack. Nil when there is none, or when two packs are in the photo.
  static func readBarcode(url: URL) throws -> String? {
    let (image, _, _) = try load(url)
    let request = VNDetectBarcodesRequest()
    #if targetEnvironment(simulator)
      // The newer revisions find nothing in the simulator.
      request.revision = VNDetectBarcodesRequestRevision1
    #endif
    request.symbologies = [.ean13, .ean8]
    try VNImageRequestHandler(cgImage: image).perform([request])
    let codes = Set((request.results ?? []).compactMap(\.payloadStringValue))
    return codes.count == 1 ? codes.first : nil
  }

  /// New JPEGs at most `side` long, without anything of the original file: no place, no time, no phone. With a `share`
  /// below 1 it gives the four corners, each that part of the width and height, instead of the whole.
  static func copies(url: URL, side: Int, share: Double, quality: Double) throws -> (jpegs: [Data], width: Int, height: Int) {
    let (image, width, height) = try load(url, maxSide: Int(Double(side) / share))
    guard share < 1 else { return ([try jpeg(image, quality)], width, height) }
    let partWidth = Int(Double(image.width) * share), partHeight = Int(Double(image.height) * share)
    var corners: [Data] = []
    for y in [0, image.height - partHeight] {
      for x in [0, image.width - partWidth] {
        guard let piece = image.cropping(to: CGRect(x: x, y: y, width: partWidth, height: partHeight)) else {
          throw LabelReaderError.cannotDraw
        }
        corners.append(try jpeg(piece, quality))
      }
    }
    return (corners, width, height)
  }

  private static func jpeg(_ image: CGImage, _ quality: Double) throws -> Data {
    let data = NSMutableData()
    guard let file = CGImageDestinationCreateWithData(data, UTType.jpeg.identifier as CFString, 1, nil) else {
      throw LabelReaderError.cannotDraw
    }
    CGImageDestinationAddImage(file, image, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
    guard CGImageDestinationFinalize(file) else { throw LabelReaderError.cannotDraw }
    return data as Data
  }

  // MARK: Photo

  /// ImageIO decodes straight to the smaller size and applies the EXIF rotation, so the full bitmap is never in memory.
  private static func load(_ url: URL, maxSide: Int = maxPhotoSide) throws -> (CGImage, Int, Int) {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary),
      let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
      let rawWidth = properties[kCGImagePropertyPixelWidth] as? Int,
      let rawHeight = properties[kCGImagePropertyPixelHeight] as? Int,
      let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceShouldCacheImmediately: true,
        kCGImageSourceThumbnailMaxPixelSize: min(maxSide, max(rawWidth, rawHeight)),
      ] as CFDictionary)
    else { throw LabelReaderError.cannotOpenPhoto }
    let turned = (properties[kCGImagePropertyOrientation] as? Int ?? 1) >= 5
    return (image, turned ? rawHeight : rawWidth, turned ? rawWidth : rawHeight)
  }

  // MARK: Tiles

  struct Tile {
    /// Pixels in the photo, origin at the top left.
    let pixels: CGRect
    let photo: CGSize

    func toPhoto(_ box: CGRect) -> CGRect {
      CGRect(
        x: (pixels.minX + box.minX * pixels.width) / photo.width,
        y: (pixels.minY + box.minY * pixels.height) / photo.height,
        width: box.width * pixels.width / photo.width,
        height: box.height * pixels.height / photo.height
      )
    }

    /// True for a word lying on an edge that cuts through the photo: it may be half a word.
    func cuts(_ box: CGRect) -> Bool {
      let margin: CGFloat = 0.004
      return (box.minX < margin && pixels.minX > 0) || (box.maxX > 1 - margin && pixels.maxX < photo.width - 1)
        || (box.minY < margin && pixels.minY > 0) || (box.maxY > 1 - margin && pixels.maxY < photo.height - 1)
    }
  }

  /// 3×2 tiles, three along the longer side.
  static func tiles(width: Int, height: Int) -> [Tile] {
    let photo = CGSize(width: width, height: height)
    let columns = width >= height ? 3 : 2
    let rows = width >= height ? 2 : 3
    func spans(_ length: CGFloat, _ count: Int) -> [(CGFloat, CGFloat)] {
      let size = length / (CGFloat(count) - CGFloat(count - 1) * tileOverlap)
      return (0..<count).map { (CGFloat($0) * size * (1 - tileOverlap), size) }
    }
    return spans(photo.height, rows).flatMap { y in
      spans(photo.width, columns).map { x in
        let rect = CGRect(x: x.0, y: y.0, width: x.1, height: y.1).integral
        return Tile(pixels: rect.intersection(CGRect(origin: .zero, size: photo)), photo: photo)
      }
    }
  }

  private static func enlarge(_ image: CGImage, _ tile: Tile) throws -> CGImage {
    guard let part = image.cropping(to: tile.pixels) else { throw LabelReaderError.cannotDraw }
    let scale = max(1, min(2, maxTileSide / CGFloat(max(part.width, part.height))))
    let size = CGSize(width: CGFloat(part.width) * scale, height: CGFloat(part.height) * scale)
    guard let context = CGContext(
      data: nil, width: Int(size.width), height: Int(size.height), bitsPerComponent: 8, bytesPerRow: 0,
      space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue
    ) else { throw LabelReaderError.cannotDraw }
    context.interpolationQuality = .high
    context.draw(part, in: CGRect(x: 0, y: 0, width: Int(size.width), height: Int(size.height)))
    guard let result = context.makeImage() else { throw LabelReaderError.cannotDraw }
    return result
  }

  // MARK: Vision

  private static func recognize(_ image: CGImage) throws -> [OcrLine] {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["tr-TR", "en-US"]
    request.usesLanguageCorrection = true
    try VNImageRequestHandler(cgImage: image).perform([request])
    return (request.results ?? []).compactMap { observation in
      guard let candidate = observation.topCandidates(1).first else { return nil }
      let words = split(candidate, fallback: observation.boundingBox)
      return words.isEmpty ? nil : OcrLine(words: words, confidence: Double(candidate.confidence))
    }
  }

  private static func split(_ candidate: VNRecognizedText, fallback: CGRect) -> [OcrWord] {
    let text = candidate.string
    return text.split(whereSeparator: \.isWhitespace).map { part in
      let box = (try? candidate.boundingBox(for: part.startIndex..<part.endIndex))?.boundingBox ?? fallback
      return OcrWord(text: String(part), box: flip(box))
    }
  }

  private static func detectText(_ image: CGImage) throws -> [CGRect] {
    let request = VNDetectTextRectanglesRequest()
    try VNImageRequestHandler(cgImage: image).perform([request])
    return (request.results ?? []).map { flip($0.boundingBox) }
  }

  /// Vision counts from the bottom left, screens from the top left.
  private static func flip(_ box: CGRect) -> CGRect {
    CGRect(x: box.minX, y: 1 - box.maxY, width: box.width, height: box.height)
  }

  // MARK: Merging

  private static func share(_ box: CGRect, coveredBy other: CGRect) -> CGFloat {
    let common = box.intersection(other)
    guard !common.isNull, box.width > 0, box.height > 0 else { return 0 }
    return common.width * common.height / (box.width * box.height)
  }

  /// The runs of words in a tile line that no known word covers. Works on words, not lines: the upright box of a long,
  /// slightly tilted line also covers its neighbours and would hide exactly the line we are looking for.
  private static func uncovered(_ line: OcrLine, tile: Tile, known: [OcrWord]) -> [OcrLine] {
    var runs: [[OcrWord]] = [[]]
    for word in line.words {
      let box = tile.toPhoto(word.box)
      let covered = known.map { share(box, coveredBy: $0.box) }.reduce(0, +) > 0.4
      if covered || tile.cuts(word.box) {
        if !runs[runs.count - 1].isEmpty { runs.append([]) }
      } else {
        runs[runs.count - 1].append(OcrWord(text: word.text, box: box))
      }
    }
    return runs.filter { !$0.isEmpty }.map { OcrLine(words: $0, confidence: line.confidence) }
  }

  private static func sameRow(_ a: CGRect, _ b: CGRect) -> Bool {
    let common = min(a.maxY, b.maxY) - max(a.minY, b.minY)
    return common > 0.5 * min(a.height, b.height)
  }

  /// One printed line is read in pieces by neighbouring tiles; put the pieces back together.
  private static func joinFragments(_ fragments: [OcrLine]) -> [OcrLine] {
    var joined: [OcrLine] = []
    for piece in fragments.sorted(by: { $0.box.minX < $1.box.minX }) {
      let first = piece.words[0].box
      let match = joined.firstIndex { line in
        let last = line.words[line.words.count - 1].box
        return sameRow(last, first) && first.minX > last.midX && first.minX - last.maxX < 2 * max(last.height, first.height)
      }
      if let match {
        joined[match].words += piece.words
        joined[match].confidence = min(joined[match].confidence, piece.confidence)
      } else {
        joined.append(piece)
      }
    }
    return joined.sorted { $0.box.minY < $1.box.minY }
  }

  /// Reading order: after the last line that stands above it, or to its left, at the same horizontal place.
  private static func insert(_ line: OcrLine, into lines: inout [OcrLine]) {
    var position = 0
    for (index, other) in lines.enumerated() {
      guard let near = other.words.min(by: { gap($0.box, line.box) < gap($1.box, line.box) })?.box else { continue }
      let mine = line.words.min(by: { gap($0.box, near) < gap($1.box, near) })?.box ?? line.box
      let before = sameRow(near, mine) ? near.midX < mine.midX : gap(near, line.box) == 0 && near.midY < mine.midY
      if before { position = index + 1 }
    }
    lines.insert(line, at: position)
  }

  private static func gap(_ a: CGRect, _ b: CGRect) -> CGFloat {
    max(0, max(a.minX, b.minX) - min(a.maxX, b.maxX))
  }

  private static func isRead(_ region: CGRect, by words: [OcrWord]) -> Bool {
    words.map { share(region, coveredBy: $0.box) }.reduce(0, +) > 0.3
  }
}
