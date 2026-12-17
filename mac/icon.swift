// Draws the app icon (a plain memory card) as a 1024 px PNG. Usage: icon <out.png>
import Cocoa
let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 1024, pixelsHigh: 1024, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
func box(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ r: CGFloat, _ c: UInt32) {
    NSColor(red: CGFloat(c >> 16) / 255, green: CGFloat(c >> 8 & 255) / 255, blue: CGFloat(c & 255) / 255, alpha: 1).setFill()
    NSBezierPath(roundedRect: NSRect(x: x, y: y, width: w, height: h), xRadius: r, yRadius: r).fill()
}
box(100, 100, 824, 824, 185, 0x1B1A1F)
let card = NSBezierPath(); card.windingRule = .evenOdd
for shape in [[(28.0, 20.0), (56, 20), (70, 34), (70, 76), (28, 76)], [(38, 52), (60, 52), (60, 66), (38, 66)]] {
    for (i, q) in shape.enumerated() { let t = NSPoint(x: 100 + q.0 * 824 / 96, y: 924 - q.1 * 824 / 96); if i == 0 { card.move(to: t) } else { card.line(to: t) } }
    card.close()
}
NSColor(red: 1, green: 0.54, blue: 0.72, alpha: 1).setFill(); card.fill()
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
