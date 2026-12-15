import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        NeogramViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

class NeogramViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        // Swiping in from the left edge goes back through the web view's history, as it does in
        // Safari. On a phone an open chat has its own history entry (src/App.tsx), so the swipe
        // returns to the chat list
        webView?.allowsBackForwardNavigationGestures = true
        // The page itself never scrolls (the chat list and the chat scroll inside it), so dragging
        // the header or the composer must not pull the whole app around like a web page. The lists
        // keep their own bounce
        webView?.scrollView.bounces = false
        webView?.scrollView.alwaysBounceVertical = false
    }
}
