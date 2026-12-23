import Foundation

public struct AppleChallenge: Decodable, Sendable {
    let challenge: String
    public let nonce: String
}

public struct AppleProof: Encodable, Sendable {
    let challenge: String
    let user: String
    let identity_token: String

    public init(challenge: AppleChallenge, user: String, token: Data) throws {
        guard !user.isEmpty, let jwt = String(data: token, encoding: .utf8), !jwt.isEmpty else {
            throw VoiceFailure.invalidResponse
        }
        self.challenge = challenge.challenge
        self.user = user
        self.identity_token = jwt
    }
}

public enum AppleResult: Sendable {
    case signedIn(String)
    case confirmEmail(String, String)
}
