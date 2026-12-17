import AppKit
let s: CGFloat = 1024
let img = NSImage(size: NSSize(width: s, height: s))
img.lockFocus()
let ctx = NSGraphicsContext.current!.cgContext
NSColor(red: 0.043, green: 0.043, blue: 0.047, alpha: 1).setFill()
NSBezierPath(roundedRect: NSRect(x: 100, y: 100, width: 824, height: 824), xRadius: 185, yRadius: 185).fill()
let gold = NSColor(red: 0.788, green: 0.635, blue: 0.325, alpha: 1)
let light = NSColor(red: 0.945, green: 0.824, blue: 0.498, alpha: 1)
let c = CGPoint(x: 512, y: 512)
// glow
let g = CGGradient(colorsSpace: nil, colors: [light.withAlphaComponent(0.55).cgColor, gold.withAlphaComponent(0).cgColor] as CFArray, locations: [0, 1])!
ctx.drawRadialGradient(g, startCenter: c, startRadius: 0, endCenter: c, endRadius: 230, options: [])
func arc(_ r: CGFloat, _ w: CGFloat, _ a0: CGFloat, _ a1: CGFloat, _ col: NSColor) {
  let p = NSBezierPath(); p.appendArc(withCenter: c, radius: r, startAngle: a0, endAngle: a1); p.lineWidth = w; col.setStroke(); p.stroke()
}
arc(150, 10, 20, 250, light); arc(150, 10, 275, 345, light)
arc(205, 22, 60, 140, gold); arc(205, 22, 170, 230, gold); arc(205, 22, 290, 20, gold)
for i in 0..<72 { let a = CGFloat(i) * 5 * .pi / 180; let r0: CGFloat = 262, r1: CGFloat = i % 6 == 0 ? 290 : 276
  let p = NSBezierPath(); p.move(to: CGPoint(x: c.x + r0 * cos(a), y: c.y + r0 * sin(a))); p.line(to: CGPoint(x: c.x + r1 * cos(a), y: c.y + r1 * sin(a)))
  p.lineWidth = 4; gold.withAlphaComponent(0.6).setStroke(); p.stroke() }
light.setFill(); NSBezierPath(ovalIn: NSRect(x: 482, y: 482, width: 60, height: 60)).fill()
img.unlockFocus()
let rep = NSBitmapImageRep(data: img.tiffRepresentation!)!
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
