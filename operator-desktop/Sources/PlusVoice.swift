import AVFoundation
import Foundation
import Speech

/// The Mac's own voice in and out. Recognition runs on-device where the
/// Mac supports it; nothing is recorded or kept. Events go to the pages
/// through `emit`: word progress while speaking, partial transcripts and
/// the microphone level while listening.
@MainActor
final class Voice: NSObject, AVSpeechSynthesizerDelegate {
    static let shared = Voice()
    var emit: ([String: Any]) -> Void = { _ in }

    private let synthesizer = AVSpeechSynthesizer()
    private let engine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var silence: Timer?
    private var limit: Timer?
    private var lastLevel = Date.distantPast
    private var heardSomething = false
    private var transcript = ""

    override init() {
        super.init()
        synthesizer.delegate = self
    }

    /// The best installed voice for the Mac's language: premium, then enhanced.
    private lazy var voice: AVSpeechSynthesisVoice? = {
        let language = Locale.preferredLanguages.first ?? "en-US"
        let prefix = String(language.prefix(2))
        let voices = AVSpeechSynthesisVoice.speechVoices().filter { $0.language.hasPrefix(prefix) }
        return voices.max { $0.quality.rawValue < $1.quality.rawValue } ?? AVSpeechSynthesisVoice(language: language)
    }()

    func speak(_ text: String) {
        stopListening(final: false)
        if synthesizer.isSpeaking { synthesizer.stopSpeaking(at: .immediate) }
        let utterance = AVSpeechUtterance(string: String(text.prefix(4000)))
        utterance.voice = voice
        utterance.rate = AVSpeechUtteranceDefaultSpeechRate * 1.02
        utterance.preUtteranceDelay = 0.05
        synthesizer.speak(utterance)
    }

    func stopSpeaking() {
        if synthesizer.isSpeaking { synthesizer.stopSpeaking(at: .word) }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didStart utterance: AVSpeechUtterance) {
        Task { @MainActor in self.emit(["type": "speech", "state": "start"]) }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, willSpeakRangeOfSpeechString range: NSRange, utterance: AVSpeechUtterance) {
        Task { @MainActor in self.emit(["type": "speech", "state": "word", "location": range.location, "length": range.length]) }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        Task { @MainActor in self.emit(["type": "speech", "state": "end"]) }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        Task { @MainActor in self.emit(["type": "speech", "state": "cancel"]) }
    }

    // MARK: Listening

    private func authorize() async -> Bool {
        let speech: Bool = await withCheckedContinuation { c in
            SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0 == .authorized) }
        }
        guard speech else { return false }
        switch AVCaptureDevice.authorizationStatus(for: .audio) {
        case .authorized: return true
        case .notDetermined: return await AVCaptureDevice.requestAccess(for: .audio)
        default: return false
        }
    }

    func startListening() async throws {
        stopSpeaking()
        stopListening(final: false)
        guard await authorize() else { throw OperatorFailure("speech_denied") }
        guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: Locale.preferredLanguages.first ?? "en-US")) ?? SFSpeechRecognizer(), recognizer.isAvailable else {
            throw OperatorFailure("speech_unavailable")
        }
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        if recognizer.supportsOnDeviceRecognition { request.requiresOnDeviceRecognition = true }
        self.request = request
        transcript = ""
        heardSomething = false

        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0 else { throw OperatorFailure("speech_unavailable") }
        input.removeTap(onBus: 0)
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, _ in
            request.append(buffer)
            guard let channel = buffer.floatChannelData?[0] else { return }
            let n = Int(buffer.frameLength)
            var sum: Float = 0
            for i in 0..<n { sum += channel[i] * channel[i] }
            let rms = n > 0 ? sqrt(sum / Float(n)) : 0
            let level = min(1, Double(rms) * 12)
            Task { @MainActor in self?.reportLevel(level) }
        }
        engine.prepare()
        do { try engine.start() } catch { input.removeTap(onBus: 0); throw OperatorFailure("speech_unavailable") }

        task = recognizer.recognitionTask(with: request) { [weak self] result, error in
            Task { @MainActor in
                guard let self = self else { return }
                if let result = result {
                    self.transcript = String(result.bestTranscription.formattedString.prefix(2000))
                    self.heardSomething = !self.transcript.isEmpty
                    if result.isFinal { self.stopListening(final: true); return }
                    self.emit(["type": "listen", "state": "partial", "transcript": self.transcript])
                    self.armSilenceTimer(1.4)
                } else if error != nil, self.request != nil {
                    if self.heardSomething { self.stopListening(final: true) } else {
                        self.emit(["type": "listen", "state": "error", "error": "speech_unavailable"])
                        self.stopListening(final: false)
                    }
                }
            }
        }
        emit(["type": "listen", "state": "start"])
        armSilenceTimer(7)
        limit = Timer.scheduledTimer(withTimeInterval: 30, repeats: false) { [weak self] _ in Task { @MainActor in self?.stopListening(final: true) } }
    }

    private func reportLevel(_ level: Double) {
        guard request != nil, Date().timeIntervalSince(lastLevel) > 1.0 / 20 else { return }
        lastLevel = Date()
        emit(["type": "level", "value": level])
    }

    /// Stop after a pause: shorter once something has been said.
    private func armSilenceTimer(_ seconds: TimeInterval) {
        silence?.invalidate()
        silence = Timer.scheduledTimer(withTimeInterval: seconds, repeats: false) { [weak self] _ in
            Task { @MainActor in self?.stopListening(final: true) }
        }
    }

    func stopListening(final: Bool) {
        guard request != nil else { return }
        silence?.invalidate()
        limit?.invalidate()
        if engine.isRunning { engine.stop() }
        engine.inputNode.removeTap(onBus: 0)
        request?.endAudio()
        task?.cancel()
        request = nil
        task = nil
        emit(["type": "level", "value": 0])
        if final { emit(["type": "listen", "state": "final", "transcript": transcript]) }
        emit(["type": "listen", "state": "end"])
    }
}
