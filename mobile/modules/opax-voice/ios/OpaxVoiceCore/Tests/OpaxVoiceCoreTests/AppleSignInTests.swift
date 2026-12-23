import XCTest
@testable import OpaxVoiceCore

@MainActor final class AppleSignInTests: SafeVoiceTestCase {
    let email = "reader@privaterelay.appleid.com"
    let user = "opaque-apple-id"
    let challenge = String(repeating: "c", count: 43)
    let link = String(repeating: "p", count: 43)

    private func makeProof(_ rig: Rig, deleting: Bool = false) async throws -> AppleProof {
        let route: AuthRoute = deleting ? .appleDeletionChallenge : .appleChallenge
        await rig.http.setResponse(route, HTTPResponse(status: 200, body: json([
            "nonce": String(repeating: "a", count: 64), "challenge": challenge
        ])))
        let value = try await rig.client.appleChallenge(deleting: deleting)
        return try AppleProof(challenge: value, user: user, token: Data("opaque.signed.token".utf8))
    }
    private func signIn(_ rig: Rig) async throws {
        await rig.store.clear()
        let proof = try await makeProof(rig)
        let cookie = "__Host-opax_session=\(fixtureToken); Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000"
        await rig.http.setResponse(.appleSignIn, HTTPResponse(status: 200, headers: ["Set-Cookie": cookie],
                                                            body: json(["email": email, "signed_in": true])))
        guard case .signedIn(let address) = try await rig.client.signInWithApple(proof) else { return XCTFail() }
        XCTAssertEqual(address, email)
    }

    func testAppleSessionSurvivesRelaunchAndRevocationClearsIt() async throws {
        let rig = try await Rig.make()
        try await signIn(rig)
        let requests = await rig.http.requests
        XCTAssertTrue(requests.allSatisfy { $0.value(forHTTPHeaderField: "Cookie") == nil })
        let body = try JSONDecoder().decode([String: String].self, from: XCTUnwrap(requests.last?.httpBody))
        XCTAssertEqual(body, ["identity_token":"opaque.signed.token", "challenge":challenge, "user":user])
        let session = await rig.store.read()
        let data = try XCTUnwrap(session).storageData()
        XCTAssertEqual(try SessionCredential.fromStorage(data).appleUser, user)
        XCTAssertFalse(String(decoding: data, as: UTF8.self).contains("opaque.signed.token"))
        let kept = await rig.client.checkAppleSession { _ in false }
        XCTAssertFalse(kept)
        let revoked = await rig.client.checkAppleSession { $0 == "opaque-apple-id" }
        let after = await rig.store.read()
        XCTAssertTrue(revoked)
        XCTAssertNil(after)
        await rig.close()
    }

    func testLinkRequiresCodeAndOrdinaryEmailNeverInheritsAnAbandonedLink() async throws {
        for ordinary in [false, true] {
            let rig = try await Rig.make()
            await rig.store.clear()
            let proof = try await makeProof(rig)
            await rig.http.setResponse(.appleSignIn, HTTPResponse(status: 200,
                body: json(["email":email, "signed_in":false, "apple_link":link])))
            guard case .confirmEmail(let address, let id) = try await rig.client.signInWithApple(proof) else { return XCTFail() }
            XCTAssertEqual(address, email)
            let before = await rig.store.read()
            XCTAssertNil(before)
            let code = ordinary ? try await rig.client.requestCode(email: email) : try await rig.client.resendAppleCode(challengeID: id)
            try await rig.client.consumeCode(challengeID: code.challengeID, code: "12345678")
            let request = await rig.http.requests.last
            let body = try JSONDecoder().decode([String: String].self, from: XCTUnwrap(request?.httpBody))
            XCTAssertEqual(body["apple_link"], ordinary ? nil : link)
            let stored = await rig.store.read()
            XCTAssertEqual(stored?.appleUser, ordinary ? nil : user)
            await rig.close()
        }
    }

    func testAppleDeletionRequiresSameAppleAccountAndSuccessfulResponse() async throws {
        let rig = try await Rig.make()
        try await signIn(rig)
        let proof = try await makeProof(rig, deleting: true)
        let wrong = try AppleProof(challenge: AppleChallenge(challenge: challenge, nonce: ""), user: "other", token: Data("token".utf8))
        do { _ = try await rig.controller.deleteAccount(apple: wrong); XCTFail() } catch {}
        let stillHeld = await rig.client.hasAppleSession()
        XCTAssertTrue(stillHeld)
        await rig.http.setResponse(.appleDelete, HTTPResponse(status: 200, body: json(["deleted":true,"signed_out":true])))
        let result = try await rig.controller.deleteAccount(apple: proof)
        let after = await rig.store.read()
        XCTAssertTrue(result.deleted)
        XCTAssertNil(after)
        await rig.close()
    }
}
