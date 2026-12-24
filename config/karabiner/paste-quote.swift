import AppKit
import CoreGraphics

func quote(_ text: String) -> String {
    var normalized = text.replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\r", with: "\n")
    if normalized.hasSuffix("\n") { normalized.removeLast() }
    return normalized.components(separatedBy: "\n").map { "> " + $0 }.joined(separator: "\n") + "\n\n"
}

func pasteQuote() {
    let board = NSPasteboard.general
    let originalCount = board.changeCount
    guard let text = board.string(forType: .string), !text.isEmpty else { return }
    var saved: [NSPasteboardItem] = []
    for original in board.pasteboardItems ?? [] {
        let copy = NSPasteboardItem()
        for type in original.types {
            guard let data = original.data(forType: type), copy.setData(data, forType: type) else { return }
        }
        saved.append(copy)
    }
    guard board.changeCount == originalCount,
          let down = CGEvent(keyboardEventSource: nil, virtualKey: 9, keyDown: true),
          let up = CGEvent(keyboardEventSource: nil, virtualKey: 9, keyDown: false) else { return }
    let item = NSPasteboardItem()
    guard item.setString(quote(text), forType: .string) else { return }
    var writtenCount = board.clearContents()
    defer {
        if board.changeCount == writtenCount {
            board.clearContents()
            if !saved.isEmpty { board.writeObjects(saved) }
        }
    }
    guard board.writeObjects([item]) else { return }
    writtenCount = board.changeCount
    down.flags = .maskCommand
    up.flags = .maskCommand
    down.post(tap: .cgSessionEventTap)
    up.post(tap: .cgSessionEventTap)
    // Wait only before restoring the clipboard, not before sending Paste.
    Thread.sleep(forTimeInterval: 0.5)
}

if CommandLine.arguments.count == 3 && CommandLine.arguments[1] == "--test" {
    print(quote(CommandLine.arguments[2]), terminator: "")
} else if !CGPreflightPostEventAccess() {
    // Ask the launcher to use its existing System Events fallback instead.
    exit(77)
} else {
    pasteQuote()
}
