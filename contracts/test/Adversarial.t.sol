// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {IOneMore} from "../src/IOneMore.sol";
import {OneMore} from "../src/OneMore.sol";
import {DecisionVerifier} from "../src/DecisionVerifier.sol";
import {RoundHarness} from "./RoundHarness.sol";

/// @dev Exposes the real library through a call, so a rejected list can be caught.
contract CheckHarness {
    function check(
        DecisionVerifier.Evidence memory e,
        IOneMore.Decision calldata d,
        uint8 exitRank,
        uint8 original
    ) external pure returns (uint8) {
        return DecisionVerifier.check(e, d, exitRank, original);
    }
}

/// @notice Person B's review: a skipped student, a wrong signer and a second exit.
contract AdversarialTest is RoundHarness {
    uint256 private constant CURVE_ORDER =
        0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141;
    bytes32 private constant PRESENTATION_TYPEHASH = keccak256(
        "Presentation(bytes32 credentialDigest,uint8 fund,string audience,bytes32 challenge,uint64 expiresAt)"
    );

    // ---------- Skipped student ----------

    /// Isha leaves and Kabir should be promoted. No excuse of any kind may skip them.
    function testNoWitnessCanSkipKabirWhenIshaLeaves() public {
        _freeze();
        (IOneMore.Decision memory initial, IOneMore.Alternative[] memory alts) = _lists();
        uint8[5][3] memory unfair =
            [[0, 1, NONE, NONE, 3], [1, 2, NONE, NONE, 3], [0, 2, NONE, NONE, 3]];
        for (uint256 u; u < unfair.length; ++u) {
            alts[2].decision.funds = unfair[u];
            for (uint256 w; w < 256; ++w) {
                alts[2].decision.shortages[3] = uint8(w);
                require(!_opens(initial, alts), "Kabir was skipped");
            }
        }
        // Control: the honest list still opens, so the rejections above mean something.
        (initial, alts) = _lists();
        require(_opens(initial, alts), "honest list rejected");
    }

    /// Any accepted list must fund exactly the students a complete, truthful search would fund.
    function testFuzzAcceptedListsAreAlwaysCorrect(uint256 seed) public {
        CheckHarness target = new CheckHarness();
        uint8[5] memory truth;
        DecisionVerifier.Evidence memory e;
        for (uint256 i; i < 5; ++i) {
            seed = _next(seed);
            truth[i] = uint8(seed & 15);
            // Two draws: most answers are published, some stay hidden from the contract.
            uint8 open = uint8((seed >> 8) & 15) | uint8((seed >> 16) & 15);
            e.yes[i] = truth[i] & open;
            e.no[i] = ~truth[i] & open & 15;
        }
        uint8 fair = _fairSet(truth, 0);
        for (uint256 n; n < 24; ++n) {
            seed = _next(seed);
            _attack(target, e, seed, 0, 0, fair);
            uint8 leaver = uint8(seed >> 200) % 5 + 1;
            if ((fair & (uint8(1) << (leaver - 1))) != 0) {
                _attack(target, e, _next(seed), leaver, fair, _fairSet(truth, leaver));
            }
        }
    }

    /// Guards the fuzz test above against passing only because everything was rejected.
    function testAttackGeneratorDoesProduceAcceptedLists() public {
        CheckHarness target = new CheckHarness();
        DecisionVerifier.Evidence memory e;
        for (uint256 i; i < 5; ++i) {
            e.yes[i] = full[i];
            e.no[i] = ~full[i] & 15;
        }
        uint256 accepted;
        uint256 seed = 1;
        for (uint256 n; n < 400; ++n) {
            seed = _next(seed);
            if (_attack(target, e, seed, 0, 0, _fairSet(full, 0))) ++accepted;
        }
        require(accepted > 5 && accepted < 400, "generator is vacuous");
    }

    // ---------- Wrong signer ----------

    function testEveryOtherKeyIsRejectedAsIssuerAndHolder() public {
        _create();
        Signed memory data = _signed(4);
        bytes32 digest = app.credentialDigest(data.credential);
        uint256[7] memory keys = [uint256(1), 2, 3, 5, SPONSOR_A, SPONSOR_B, 999];
        for (uint256 i; i < keys.length; ++i) {
            data = _signed(4);
            data.issuerSignature = _sign(keys[i], digest);
            require(!_registers(data), "wrong issuer accepted");
            data = _signed(4);
            data.consent = _sign(keys[i], app.consentDigest(digest, data.mask));
            require(!_registers(data), "wrong holder accepted");
        }
        // The holder cannot vouch for their own eligibility, nor the issuer consent for them.
        data = _signed(4);
        data.issuerSignature = _sign(4, digest);
        require(!_registers(data), "self-issued credential accepted");
        data = _signed(4);
        data.consent = _sign(ISSUER, app.consentDigest(digest, data.mask));
        require(!_registers(data), "issuer consented for the holder");
        require(_registers(_signed(4)), "honest registration rejected");
    }

    function testMirroredSignatureIsRejected() public {
        _create();
        Signed memory data = _signed(4);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(ISSUER, app.credentialDigest(data.credential));
        data.issuerSignature =
            abi.encodePacked(r, bytes32(CURVE_ORDER - uint256(s)), v == 27 ? uint8(28) : uint8(27));
        require(!_registers(data), "malleable signature accepted");
    }

    /// A private one-fact answer must never double as permission to publish.
    function testPrivatePresentationCannotBeUsedAsPublicConsent() public {
        _create();
        Signed memory data = _signed(4);
        bytes32 digest = app.credentialDigest(data.credential);
        bytes32 domain = keccak256(
            abi.encode(
                keccak256(
                    "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"
                ),
                keccak256("OneMore"),
                keccak256("1"),
                block.chainid,
                address(app)
            )
        );
        for (uint8 fund; fund < 4; ++fund) {
            bytes32 inner = keccak256(
                abi.encode(
                    PRESENTATION_TYPEHASH,
                    digest,
                    fund,
                    keccak256("https://verifier.example"),
                    ROUND,
                    uint64(1_800_000_300)
                )
            );
            data = _signed(4);
            data.consent = _sign(4, keccak256(abi.encodePacked(hex"1901", domain, inner)));
            require(!_registers(data), "presentation reused as consent");
        }
    }

    function testCredentialFromAnotherContractIsRejected() public {
        OneMore first = app;
        _create();
        Signed memory data = _signed(4);
        app = OneMore(vm.deployCode("OneMore.sol:OneMore"));
        _create();
        require(!_registers(data), "credential crossed contracts");
        app = first;
        require(_registers(data), "control failed");
    }

    // ---------- Second exit ----------

    function testNobodyCanActAfterTheFirstExit() public {
        _open();
        _exit(3);
        for (uint8 rank = 1; rank <= 5; ++rank) {
            require(!_withdraws(vm.addr(rank)), "second exit accepted");
        }
        require(!_withdraws(address(this)), "coordinator exit accepted");
        vm.warp(policy.withdrawalDeadline);
        for (uint8 rank = 1; rank <= 5; ++rank) {
            require(!_withdraws(vm.addr(rank)), "late exit accepted");
        }
        vm.expectRevert(IOneMore.WrongPhase.selector);
        app.finalize(ROUND);
        require(app.getRound(ROUND).exitRank == 3, "exit changed");
        require(app.getReceipt(ROUND, ids[3]).currentFund == 0, "Kabir lost the waiver");
    }

    function testCoordinatorCannotRewriteAnOpenOrFinalRound() public {
        _open();
        _assertLocked();
        _exit(5);
        _assertLocked();
        require(app.getReceipt(ROUND, ids[3]).currentFund == NONE, "Kabir changed");
    }

    function testNoExitBeforeOffersOpen() public {
        _create();
        _registerAll();
        for (uint8 rank = 1; rank <= 5; ++rank) {
            require(!_withdraws(vm.addr(rank)), "exit while registering");
        }
        app.freeze(ROUND);
        for (uint8 rank = 1; rank <= 5; ++rank) {
            require(!_withdraws(vm.addr(rank)), "exit while frozen");
        }
    }

    // ---------- Accepted by design, worth knowing ----------

    /// The contract does not stop a trusted party from also being an applicant.
    function testKnownLimitTrustedPartyMayAlsoApply() public {
        _create();
        Signed memory data = _signed(4);
        data.credential.holder = vm.addr(SPONSOR_A);
        bytes32 digest = app.credentialDigest(data.credential);
        data.issuerSignature = _sign(ISSUER, digest);
        data.consent = _sign(SPONSOR_A, app.consentDigest(digest, data.mask));
        require(_registers(data), "behaviour changed: update the trust notes");
    }

    /// The contract sets no minimum withdrawal window. Sponsors must check the dates they sign.
    function testKnownLimitWithdrawalWindowMayBeOneSecond() public {
        policy.withdrawalDeadline = policy.registrationDeadline + 1;
        _freeze();
        vm.warp(policy.registrationDeadline - 1);
        (IOneMore.Decision memory initial, IOneMore.Alternative[] memory alts) = _lists();
        app.openOffers(ROUND, initial, alts);
        vm.warp(policy.withdrawalDeadline);
        require(!_withdraws(vm.addr(3)), "behaviour changed: update the trust notes");
    }

    // ---------- Helpers ----------

    function _opens(IOneMore.Decision memory d, IOneMore.Alternative[] memory a)
        private
        returns (bool)
    {
        try app.openOffers(ROUND, d, a) {
            return true;
        } catch {
            return false;
        }
    }

    function _registers(Signed memory d) private returns (bool) {
        try app.register(d.credential, d.issuerSignature, d.mask, d.consent, d.openings) {
            return true;
        } catch {
            return false;
        }
    }

    function _withdraws(address who) private returns (bool) {
        vm.prank(who);
        try app.withdraw(ROUND) {
            return true;
        } catch {
            return false;
        }
    }

    function _assertLocked() private {
        (IOneMore.Decision memory initial, IOneMore.Alternative[] memory alts) = _lists();
        require(!_opens(initial, alts), "offers replaced");
        require(!_registers(_signed(4)), "registration replaced");
        bytes32 digest = app.policyDigest(policy);
        bytes memory a = _sign(SPONSOR_A, digest);
        bytes memory b = _sign(SPONSOR_B, digest);
        vm.expectRevert(IOneMore.RoundExists.selector);
        app.createRound(policy, a, b);
        vm.expectRevert(IOneMore.WrongPhase.selector);
        app.freeze(ROUND);
    }

    function _next(uint256 seed) private pure returns (uint256) {
        return uint256(keccak256(abi.encode(seed)));
    }

    /// Build a plausible but possibly unfair list and assert the verifier's answer.
    function _attack(
        CheckHarness target,
        DecisionVerifier.Evidence memory e,
        uint256 seed,
        uint8 exitRank,
        uint8 original,
        uint8 fair
    ) private view returns (bool) {
        IOneMore.Decision memory d = _craft(e, seed, exitRank);
        try target.check(e, d, exitRank, original) returns (uint8 recipients) {
            require(recipients == fair, "unfair list accepted");
            return true;
        } catch {
            return false;
        }
    }

    function _craft(DecisionVerifier.Evidence memory e, uint256 seed, uint8 exitRank)
        private
        pure
        returns (IOneMore.Decision memory d)
    {
        uint8 used;
        for (uint8 i; i < 5; ++i) {
            seed = _next(seed);
            d.funds[i] = NONE;
            if (i + 1 == exitRank) continue;
            // One time in four, skip this student even when a fund is available.
            if (seed & 3 != 0) {
                for (uint8 k; k < 4; ++k) {
                    uint8 f = uint8((seed >> 8) + k) & 3;
                    if (((e.yes[i] & ~used) >> f) & 1 == 1) {
                        d.funds[i] = f;
                        used |= uint8(1) << f;
                        break;
                    }
                }
            }
            if (d.funds[i] == NONE) d.shortages[i] = _excuse(e, seed >> 16, i);
        }
    }

    /// Search for any group whose public answers seem to justify leaving this student out.
    function _excuse(DecisionVerifier.Evidence memory e, uint256 seed, uint8 self)
        private
        pure
        returns (uint8)
    {
        for (uint8 k; k < 32; ++k) {
            uint8 w = uint8(seed + k) & 31;
            if ((w >> self) & 1 == 0) continue;
            uint8 possible;
            for (uint8 j; j < 5; ++j) {
                if ((w >> j) & 1 == 1) possible |= ~e.no[j] & 15;
            }
            if (_bits(w) > _bits(possible)) return w;
        }
        return uint8(seed);
    }

    /// Independent model: in rank order, keep each student if everyone kept can still be placed.
    function _fairSet(uint8[5] memory truth, uint8 exitRank) private pure returns (uint8 kept) {
        for (uint8 i; i < 5; ++i) {
            if (i + 1 == exitRank) continue;
            uint8 trial = kept | (uint8(1) << i);
            if (_placeable(truth, trial, 0, 0)) kept = trial;
        }
    }

    function _placeable(uint8[5] memory truth, uint8 group, uint8 i, uint8 used)
        private
        pure
        returns (bool)
    {
        if (i == 5) return true;
        if ((group >> i) & 1 == 0) return _placeable(truth, group, i + 1, used);
        for (uint8 f; f < 4; ++f) {
            uint8 bit = uint8(1) << f;
            if (truth[i] & bit != 0 && used & bit == 0) {
                if (_placeable(truth, group, i + 1, used | bit)) return true;
            }
        }
        return false;
    }

    function _bits(uint8 x) private pure returns (uint8 n) {
        for (; x != 0; x >>= 1) {
            n += x & 1;
        }
    }
}
