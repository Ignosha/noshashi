import AppKit
import Carbon.HIToolbox

@MainActor
final class QuickAsk {
    static let shared = QuickAsk()
    private var key: EventHotKeyRef?
    private var handler: EventHandlerRef?
    private var open: (() -> Void)?
    var available: Bool { key != nil }

    func start(_ open: @escaping () -> Void) {
        self.open = open
        var event = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        let result = InstallEventHandler(GetApplicationEventTarget(), { _, incoming, _ in
            guard let incoming = incoming else { return OSStatus(eventNotHandledErr) }
            var ident = EventHotKeyID(signature:0,id:0)
            guard GetEventParameter(incoming, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID), nil,
                                    MemoryLayout<EventHotKeyID>.size,nil,&ident) == noErr,
                  ident.signature == 0x4E4F5348, ident.id == 1 else { return OSStatus(eventNotHandledErr) }
            Task { @MainActor in QuickAsk.shared.open?() }
            return noErr
        }, 1, &event, nil, &handler)
        guard result == noErr else { return }
        let ident = EventHotKeyID(signature:0x4E4F5348,id:1)
        _ = RegisterEventHotKey(UInt32(kVK_Space),UInt32(optionKey),ident,GetApplicationEventTarget(),0,&key)
    }
}
