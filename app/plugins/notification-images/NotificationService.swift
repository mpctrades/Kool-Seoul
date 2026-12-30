import UserNotifications

/// Adds the product's picture to an alert before iOS shows it (Expo puts its address in body._richContent.image).
/// Whatever goes wrong (no connection, not a picture, too slow), the alert is shown without it.
class NotificationService: UNNotificationServiceExtension {
  private static let maxBytes = 5_000_000
  // iOS shows these only; Shopify could answer WebP.
  private static let types = ["image/jpeg": "jpg", "image/png": "png", "image/gif": "gif"]

  private var show: ((UNNotificationContent) -> Void)?
  private var content: UNMutableNotificationContent?
  private var task: URLSessionDownloadTask?

  override func didReceive(_ request: UNNotificationRequest, withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void) {
    show = contentHandler
    content = request.content.mutableCopy() as? UNMutableNotificationContent
    guard
      let content,
      let body = request.content.userInfo["body"] as? [String: Any],
      let rich = body["_richContent"] as? [String: Any],
      let address = rich["image"] as? String,
      let url = URL(string: address), url.scheme == "https"
    else {
      contentHandler(request.content)
      return
    }
    var picture = URLRequest(url: url, timeoutInterval: 15)
    picture.setValue("image/jpeg,image/png;q=0.9", forHTTPHeaderField: "Accept")
    task = URLSession.shared.downloadTask(with: picture) { [weak self] file, response, _ in
      if let file, let attachment = Self.attachment(file, response) { content.attachments = [attachment] }
      self?.finish()
    }
    task?.resume()
  }

  /// iOS stops waiting: the alert goes as it is.
  override func serviceExtensionTimeWillExpire() {
    task?.cancel()
    finish()
  }

  private func finish() {
    DispatchQueue.main.async {
      if let show = self.show, let content = self.content { show(content) }
      self.show = nil
    }
  }

  private static func attachment(_ file: URL, _ response: URLResponse?) -> UNNotificationAttachment? {
    guard
      (response as? HTTPURLResponse)?.statusCode == 200,
      let type = response?.mimeType, let ending = types[type],
      let size = try? file.resourceValues(forKeys: [.fileSizeKey]).fileSize, size <= maxBytes
    else { return nil }
    let copy = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).\(ending)")
    do {
      try FileManager.default.moveItem(at: file, to: copy)
      return try UNNotificationAttachment(identifier: "picture", url: copy)
    } catch {
      return nil
    }
  }
}
