import AuthenticationServices
import ExpoModulesCore
import OpaxVoiceCore
import UIKit

// System-rendered logo, localisation and VoiceOver behaviour.
final class AppleSignInView: ExpoView {
    let onActivate = EventDispatcher()
    private var button: ASAuthorizationAppleIDButton?
    var lightButton = false { didSet { if oldValue != lightButton { install() } } }
    required init(appContext: AppContext? = nil) {
        super.init(appContext: appContext)
        install()
    }
    private func install() {
        button?.removeFromSuperview()
        let control = ASAuthorizationAppleIDButton(type: .continue, style: lightButton ? .white : .black)
        control.cornerRadius = 12
        control.addTarget(self, action: #selector(tapped), for: .touchUpInside)
        addSubview(control)
        button = control
        setNeedsLayout()
    }
    @objc private func tapped() { onActivate([:]) }
    override func layoutSubviews() {
        super.layoutSubviews()
        button?.frame = bounds
    }
}

// The raw identity, nonce and signed token never cross the JS bridge.
@MainActor
final class AppleAuthorization: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    private let window: UIWindow
    private let challenge: AppleChallenge
    private var continuation: CheckedContinuation<AppleProof, Error>?
    private var controller: ASAuthorizationController?

    init(window: UIWindow, challenge: AppleChallenge) {
        self.window = window
        self.challenge = challenge
    }

    func authorize(deleting: Bool) async throws -> AppleProof {
        let request = ASAuthorizationAppleIDProvider().createRequest()
        request.nonce = challenge.nonce
        if !deleting { request.requestedScopes = [.email] }
        let auth = ASAuthorizationController(authorizationRequests: [request])
        controller = auth
        auth.presentationContextProvider = self
        auth.delegate = self
        defer { controller = nil }
        return try await withCheckedThrowingContinuation { continuation in
            self.continuation = continuation
            auth.performRequests()
        }
    }
    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor { window }
    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        let pending = continuation
        continuation = nil
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let token = credential.identityToken else {
            pending?.resume(throwing: VoiceFailure.invalidResponse)
            return
        }
        pending?.resume(with: Result { try AppleProof(challenge: challenge, user: credential.user, token: token) })
    }
    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        let pending = continuation
        continuation = nil
        let cancelled = (error as? ASAuthorizationError)?.code == .canceled
        pending?.resume(throwing: cancelled ? VoiceFailure.cancelled : VoiceFailure.unavailable)
    }
}
