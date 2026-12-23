import AuthenticationServices
import UIKit
import ExpoModulesCore
import OpaxVoiceCore

public final class OpaxVoiceModule: Module {
    private let controller = VoiceController()
    private var eventTask: Task<Void, Never>?
    private var levelTask: Task<Void, Never>?
    private var appleObservers: [NSObjectProtocol] = []
    deinit {
        for token in appleObservers { NotificationCenter.default.removeObserver(token) }
        eventTask?.cancel(); levelTask?.cancel()
        let owner = controller
        Task { await owner.shutdown() }
    }
    private func checkAppleSession() {
        Task { [weak self, controller] in
            await controller.checkAppleSession { [weak self] in
                self?.sendEvent("onVoiceEvent", ["type": "status", "status": NSNull(), "sessionEnded": true])
            }
        }
    }
    public func definition() -> ModuleDefinition {
        Name("OpaxVoice")
        Events("onVoiceEvent", "onVoiceLevel")
        OnCreate { [weak self] in
            guard let self else { return }
            #if !OPAX_VOICE_E2E
            for name in [ASAuthorizationAppleIDProvider.credentialRevokedNotification, UIApplication.didBecomeActiveNotification] {
                appleObservers.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                    self?.checkAppleSession()
                })
            }
            checkAppleSession()
            #endif
            eventTask = Task { [weak self, controller] in
                let call = controller.call
                for await event in call.events {
                    guard !Task.isCancelled else { break }
                    self?.sendEvent("onVoiceEvent", VoiceBridgeValue.event(event))
                }
            }
            levelTask = Task { [weak self, controller] in
                for await levels in controller.call.levels {
                    guard !Task.isCancelled else { break }
                    self?.sendEvent("onVoiceLevel", VoiceBridgeValue.levels(levels))
                }
            }
        }
        OnDestroy { [weak self] in
            guard let self else { return }
            for token in appleObservers { NotificationCenter.default.removeObserver(token) }
            appleObservers = []
            eventTask?.cancel(); eventTask = nil; levelTask?.cancel(); levelTask = nil
            Task { [controller] in await controller.shutdown() }
        }
        #if !OPAX_VOICE_E2E
        Function("supportsAppleSignIn") { true }
        View(AppleSignInView.self) {
            Events("onActivate")
            Prop("lightButton") { (view, value: Bool) in
                MainActor.assumeIsolated { view.lightButton = value }
            }
        }
        AsyncFunction("resendAppleCode") { (id: String) in await self.controller.resendAppleCode(id) }
        AsyncFunction("hasAppleSession") { await self.controller.hasAppleSession() }
        AsyncFunction("authorizeApple") { (deleting: Bool) in
            await self.controller.authorizeApple(deleting: deleting) { [weak self] challenge in
                guard let window = self?.appContext?.utilities?.currentViewController()?.view.window else {
                    throw VoiceFailure.unavailable
                }
                return try await AppleAuthorization(window: window, challenge: challenge).authorize(deleting: deleting)
            }
        }
        #endif
        AsyncFunction("snapshot") { await self.controller.snapshot() }
        AsyncFunction("status") { await self.controller.status() }
        AsyncFunction("requestCode") { (email: String) in await self.controller.requestCode(email) }
        AsyncFunction("consumeCode") { (challenge: String, code: String) in await self.controller.consumeCode(challenge, code) }
        AsyncFunction("consent") { await self.controller.consent() }
        AsyncFunction("setConsent") { (granted: Bool) in await self.controller.setConsent(granted) }
        AsyncFunction("sendText") { (text: String) in await self.controller.sendText(text) }
        AsyncFunction("discardEvidence") { await self.controller.discardEvidence() }
        AsyncFunction("background") { await self.controller.background() }
        AsyncFunction("start") { await self.controller.start() }
        AsyncFunction("mute") { (muted: Bool) in await self.controller.mute(muted) }
        AsyncFunction("end") { await self.controller.end() }
        AsyncFunction("logout") { await self.controller.logout() }
        AsyncFunction("requestDeletionCode") { await self.controller.requestDeletionCode() }
        AsyncFunction("deleteAccount") { (challenge: String, code: String) in await self.controller.deleteAccount(challenge, code) }
        AsyncFunction("communityRequest") { (path: String, method: String, body: String?) in await self.controller.communityRequest(path, method, body) }
        AsyncFunction("chatRequest") { (path: String, method: String, body: String?) in await self.controller.chatRequest(path, method, body) }
    }
}
