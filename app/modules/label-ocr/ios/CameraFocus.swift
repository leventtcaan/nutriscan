import AVFoundation
import UIKit

/// Focus and zoom of the camera on the screen. expo-camera has no tap to focus and says nothing about the lens, so this
/// finds the camera it already runs and sets the same device; it never opens one of its own.
enum CameraFocus {
  /// Small print is legible on the screen from further away, so nobody goes nearer than the lens can focus.
  static let closeZoom: CGFloat = 2
  /// 0 is the nearest the lens can go. Resting there while nothing can be read means that the pack is nearer still.
  static let nearEnd: Float = 0.05

  @MainActor
  static func preview() -> AVCaptureVideoPreviewLayer? {
    let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows)
    return windows.lazy.compactMap { find(in: $0.layer) }.first
  }

  private static func find(in layer: CALayer) -> AVCaptureVideoPreviewLayer? {
    if let preview = layer as? AVCaptureVideoPreviewLayer, preview.session != nil { return preview }
    return (layer.sublayers ?? []).lazy.compactMap { find(in: $0) }.first
  }

  static func device(of preview: AVCaptureVideoPreviewLayer) -> AVCaptureDevice? {
    preview.session?.inputs.lazy.compactMap { ($0 as? AVCaptureDeviceInput)?.device }.first { $0.hasMediaType(.video) }
  }

  /// Looks at the middle again. `close` is for small print: larger on the screen, and no searching among far distances.
  static func aim(_ device: AVCaptureDevice, close: Bool) throws {
    try device.lockForConfiguration()
    defer { device.unlockForConfiguration() }
    let zoom = close ? closeZoom : 1
    device.videoZoomFactor = min(max(zoom, device.minAvailableVideoZoomFactor), device.maxAvailableVideoZoomFactor)
    if device.isAutoFocusRangeRestrictionSupported { device.autoFocusRangeRestriction = close ? .near : .none }
    look(device, at: CGPoint(x: 0.5, y: 0.5), focus: .continuousAutoFocus)
  }

  /// Focuses once on what was tapped; `settle` then keeps following that place.
  static func focus(_ device: AVCaptureDevice, at point: CGPoint) throws {
    try device.lockForConfiguration()
    defer { device.unlockForConfiguration() }
    look(device, at: point, focus: .autoFocus)
  }

  private static func look(_ device: AVCaptureDevice, at point: CGPoint, focus: AVCaptureDevice.FocusMode) {
    // The point first: setting the mode is what starts the search.
    if device.isFocusPointOfInterestSupported { device.focusPointOfInterest = point }
    if device.isFocusModeSupported(focus) { device.focusMode = focus }
    if device.isExposurePointOfInterestSupported { device.exposurePointOfInterest = point }
    if device.isExposureModeSupported(.continuousAutoExposure) { device.exposureMode = .continuousAutoExposure }
  }

  /// Waits until the lens has stopped moving, but no longer than `patience`. True when it did.
  static func settle(_ device: AVCaptureDevice, patience: TimeInterval) async -> Bool {
    let end = Date().addingTimeInterval(patience)
    var quiet = 0
    while Date() < end {
      quiet = device.isAdjustingFocus || device.isAdjustingExposure ? 0 : quiet + 1
      // One look can fall between two moves of a search.
      if quiet == 3 {
        follow(device)
        return true
      }
      try? await Task.sleep(nanoseconds: 30_000_000)
    }
    return false
  }

  /// A single focus ends locked, and a hand does not hold still.
  private static func follow(_ device: AVCaptureDevice) {
    guard device.focusMode == .locked, device.isFocusModeSupported(.continuousAutoFocus),
      (try? device.lockForConfiguration()) != nil
    else { return }
    device.focusMode = .continuousAutoFocus
    device.unlockForConfiguration()
  }
}
