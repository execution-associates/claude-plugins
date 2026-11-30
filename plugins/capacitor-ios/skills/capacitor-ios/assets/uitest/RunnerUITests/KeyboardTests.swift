import XCTest

// Checks that a form opened from a bottom sheet stays usable with the
// software keyboard up: the focused field and the submit button sit above
// the keyboard and on screen. Adapt the three labels to your app.
//
// Keep each wait bounded: when an assertion fails, XCUITest snapshots the
// accessibility tree for triage, and on some headless Simulators that
// snapshot hangs, so run the suite under a timeout.
final class KeyboardTests: XCTestCase {
  let env = ProcessInfo.processInfo.environment

  // Element names as the accessibility tree sees them (aria-label or text).
  let openSheetButton = "New task"   // the button that opens the sheet
  let submitButton = "Add task"      // the sheet's primary action
  let tabToVisitFirst: String? = "Tasks"

  // Screenshots can hang a headless Simulator; opt in with SHOTS=1.
  func shot(_ app: XCUIApplication, _ name: String) {
    guard env["SHOTS"] == "1" else { return }
    let attachment = XCTAttachment(screenshot: app.screenshot())
    attachment.name = name
    attachment.lifetime = .keepAlways
    add(attachment)
  }

  func testSheetFormStaysAboveKeyboard() throws {
    let bundleId = try XCTUnwrap(env["APP_BUNDLE_ID"], "set TEST_RUNNER_APP_BUNDLE_ID")
    let app = XCUIApplication(bundleIdentifier: bundleId)
    app.launch()

    let open = app.webViews.buttons[openSheetButton].firstMatch
    if let tab = tabToVisitFirst {
      // The accessibility tree can show a web button before the page's
      // JavaScript handles taps, so a first tap may do nothing. Retry.
      let tabButton = app.webViews.buttons[tab].firstMatch
      XCTAssertTrue(tabButton.waitForExistence(timeout: 20), "\(tab) not found")
      for _ in 0..<3 where !open.exists {
        tabButton.tap()
        _ = open.waitForExistence(timeout: 5)
      }
    }
    XCTAssertTrue(open.waitForExistence(timeout: 10), "\(openSheetButton) not found")
    open.tap()

    let field = app.webViews.textFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 10), "no text field in the sheet")
    field.tap()

    let keyboard = app.keyboards.firstMatch
    XCTAssertTrue(keyboard.waitForExistence(timeout: 10), "software keyboard never appeared (hardware keyboard connected?)")
    sleep(2)  // let the web view settle after resizing
    shot(app, "keyboard-up")

    let submit = app.webViews.buttons[submitButton].firstMatch
    XCTAssertTrue(submit.exists, "\(submitButton) not found")
    let top = keyboard.frame.minY
    print("FRAMES keyboardTop=\(top) field=\(field.frame) submit=\(submit.frame) window=\(app.windows.firstMatch.frame)")
    XCTAssertGreaterThanOrEqual(field.frame.minY, 0, "field pushed off the top of the screen")
    XCTAssertLessThanOrEqual(field.frame.maxY, top, "keyboard covers the field")
    XCTAssertLessThanOrEqual(submit.frame.maxY, top, "keyboard covers the submit button")

    field.typeText("Typed by XCUITest")
  }
}
