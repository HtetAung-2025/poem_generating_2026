import Foundation
import CoreGraphics
import CoreText
import PDFKit
import ImageIO
import UniformTypeIdentifiers

// Portable booth IDs are recognized by the app's existing student scanner.
// Generate the input matrices with qrcode before invoking this script.
struct Booth: Decodable {
    let code: String
    let size: Int
    let modules: [Int]
}

guard CommandLine.arguments.count == 4 else {
    fatalError("Usage: swift print-student-qr.swift <matrices.json> <output.pdf> <preview-directory>")
}
let inputURL = URL(fileURLWithPath: CommandLine.arguments[1])
let outputURL = URL(fileURLWithPath: CommandLine.arguments[2])
let previewURL = URL(fileURLWithPath: CommandLine.arguments[3], isDirectory: true)
let booths = try JSONDecoder().decode([Booth].self, from: Data(contentsOf: inputURL))
let expectedCodes = (1...60).map { String(format: "K%02d", $0) }
precondition(booths.map(\.code) == expectedCodes, "Exactly K01-K60 are required, in order.")
precondition(booths.allSatisfy { $0.size > 0 && $0.modules.count == $0.size * $0.size })
try FileManager.default.createDirectory(at: outputURL.deletingLastPathComponent(), withIntermediateDirectories: true)
try FileManager.default.createDirectory(at: previewURL, withIntermediateDirectories: true)

let mm: CGFloat = 72 / 25.4
let pageWidth: CGFloat = 210 * mm
let pageHeight: CGFloat = 297 * mm
let margin: CGFloat = 10 * mm
let gap: CGFloat = 12
let headerHeight: CGFloat = 30
let footerHeight: CGFloat = 18
let cardWidth = (pageWidth - 2 * margin - gap) / 2
let cardHeight = (pageHeight - 2 * margin - headerHeight - footerHeight - gap) / 2
let contentTop = pageHeight - margin - headerHeight
let qrWidth: CGFloat = 58 * mm
let black = CGColor(gray: 0, alpha: 1)
let gray = CGColor(gray: 0.30, alpha: 1)

func text(_ value: String, x: CGFloat, y: CGFloat, size: CGFloat,
          bold: Bool = false, centered: Bool = false, color: CGColor = black,
          in context: CGContext) {
    let font = CTFontCreateWithName((bold ? "HiraginoSans-W6" : "HiraginoSans-W3") as CFString, size, nil)
    let attributes: [NSAttributedString.Key: Any] = [
        NSAttributedString.Key(kCTFontAttributeName as String): font,
        NSAttributedString.Key(kCTForegroundColorAttributeName as String): color,
    ]
    let line = CTLineCreateWithAttributedString(NSAttributedString(string: value, attributes: attributes))
    let width = CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil))
    context.textMatrix = .identity
    context.textPosition = CGPoint(x: centered ? x - width / 2 : x, y: y)
    CTLineDraw(line, context)
}

func drawQR(_ booth: Booth, rect: CGRect, in context: CGContext) {
    let quietZone = 4
    let moduleWidth = rect.width / CGFloat(booth.size + quietZone * 2)
    context.saveGState()
    context.setFillColor(CGColor(gray: 1, alpha: 1))
    context.fill(rect)
    context.setShouldAntialias(false)
    context.setFillColor(black)
    let modules = CGMutablePath()
    for row in 0..<booth.size {
        for column in 0..<booth.size where booth.modules[row * booth.size + column] == 1 {
            modules.addRect(CGRect(
                x: rect.minX + CGFloat(column + quietZone) * moduleWidth,
                y: rect.maxY - CGFloat(row + quietZone + 1) * moduleWidth,
                width: moduleWidth, height: moduleWidth
            ))
        }
    }
    // One filled path keeps shared module edges solid when a PDF viewer
    // rasterizes the vector artwork at non-integer display or printer scales.
    context.addPath(modules)
    context.fillPath()
    context.restoreGState()
}

var mediaBox = CGRect(x: 0, y: 0, width: pageWidth, height: pageHeight)
let metadata = [
    kCGPDFContextTitle as String: "Novel Student Booth QR Codes K01-K60",
    kCGPDFContextSubject as String: "60 student booth cards. A4, four cards per page, print at 100 percent.",
    kCGPDFContextCreator as String: "Novel exhibition QR print exporter",
] as CFDictionary
guard let pdf = CGContext(outputURL as CFURL, mediaBox: &mediaBox, metadata) else {
    fatalError("Could not create PDF.")
}

let pageCount = booths.count / 4
for pageIndex in 0..<pageCount {
    pdf.beginPDFPage(nil)
    pdf.setFillColor(CGColor(gray: 1, alpha: 1))
    pdf.fill(mediaBox)
    text("学生ブース QRコード", x: margin, y: pageHeight - margin - 12,
         size: 15, bold: true, in: pdf)
    text("K01 - K60", x: pageWidth - margin - 75, y: pageHeight - margin - 11,
         size: 10, color: gray, in: pdf)
    for slot in 0..<4 {
        let booth = booths[pageIndex * 4 + slot]
        let column = slot % 2
        let row = slot / 2
        let left = margin + CGFloat(column) * (cardWidth + gap)
        let top = contentTop - CGFloat(row) * (cardHeight + gap)
        let center = left + cardWidth / 2
        let card = CGRect(x: left, y: top - cardHeight, width: cardWidth, height: cardHeight)
        pdf.saveGState()
        pdf.setStrokeColor(CGColor(gray: 0.70, alpha: 1))
        pdf.setLineWidth(0.5)
        pdf.setLineDash(phase: 0, lengths: [3, 3])
        pdf.stroke(card)
        pdf.restoreGState()

        text("学生ブース", x: center, y: top - 28, size: 13, centered: true, color: gray, in: pdf)
        text(booth.code, x: center, y: top - 79, size: 40, bold: true, centered: true, in: pdf)
        drawQR(booth, rect: CGRect(x: center - qrWidth / 2, y: top - 274,
                                  width: qrWidth, height: qrWidth), in: pdf)
        text("アプリの「学生と出会う」で", x: center, y: top - 299,
             size: 10.5, centered: true, in: pdf)
        text("このQRコードを読み取ってください", x: center, y: top - 316,
             size: 10.5, centered: true, in: pdf)
        text("手入力: \(booth.code)", x: center, y: top - 340,
             size: 10, centered: true, color: gray, in: pdf)
    }
    text("A4・100%で印刷 / 点線に沿ってカット", x: margin, y: margin - 4,
         size: 9, color: gray, in: pdf)
    text("\(pageIndex + 1) / \(pageCount)", x: pageWidth - margin - 30, y: margin - 4,
         size: 9, color: gray, in: pdf)
    pdf.endPDFPage()
}
pdf.closePDF()

// Render every page using the native PDF engine, then validate text extraction.
guard let document = PDFDocument(url: outputURL), document.pageCount == pageCount,
      let cgDocument = CGPDFDocument(outputURL as CFURL) else {
    fatalError("Could not reopen the 15-page PDF.")
}
let completeText = document.string ?? ""
for code in expectedCodes {
    precondition(completeText.contains(code), "Missing booth label: \(code)")
}

let scale: CGFloat = 150 / 72
let pixelWidth = Int(ceil(pageWidth * scale))
let pixelHeight = Int(ceil(pageHeight * scale))
let colorSpace = CGColorSpaceCreateDeviceRGB()
let sheetWidth = 250 * 5
let sheetHeight = 354 * 3
let contact = CGContext(data: nil, width: sheetWidth, height: sheetHeight,
                       bitsPerComponent: 8, bytesPerRow: 0, space: colorSpace,
                       bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
contact.setFillColor(CGColor(gray: 0.83, alpha: 1))
contact.fill(CGRect(x: 0, y: 0, width: sheetWidth, height: sheetHeight))

func savePNG(_ image: CGImage, to url: URL) {
    guard let destination = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil) else {
        fatalError("Could not save preview.")
    }
    CGImageDestinationAddImage(destination, image, nil)
    precondition(CGImageDestinationFinalize(destination))
}

for index in 0..<pageCount {
    let bitmap = CGContext(data: nil, width: pixelWidth, height: pixelHeight,
                           bitsPerComponent: 8, bytesPerRow: 0, space: colorSpace,
                           bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    bitmap.setFillColor(CGColor(gray: 1, alpha: 1))
    bitmap.fill(CGRect(x: 0, y: 0, width: pixelWidth, height: pixelHeight))
    bitmap.scaleBy(x: scale, y: scale)
    bitmap.drawPDFPage(cgDocument.page(at: index + 1)!)
    let image = bitmap.makeImage()!
    savePNG(image, to: previewURL.appendingPathComponent(String(format: "page-%02d.png", index + 1)))
    let row = index / 5
    let column = index % 5
    contact.draw(image, in: CGRect(x: column * 250 + 4, y: sheetHeight - (row + 1) * 354 + 4,
                                  width: 242, height: 342))
}
savePNG(contact.makeImage()!, to: previewURL.appendingPathComponent("contact-sheet.png"))
let attributes = try FileManager.default.attributesOfItem(atPath: outputURL.path)
print("Created \(pageCount) A4 pages, \(booths.count) student cards, \(attributes[.size]!) bytes. All pages rendered.")
