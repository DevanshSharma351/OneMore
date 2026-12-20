// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {RoundHarness} from "./RoundHarness.sol";
import {IOneMore} from "../src/IOneMore.sol";
import {OneMore} from "../src/OneMore.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

contract RegistrationTest is RoundHarness {
    function testBothApprovalsRequiredAndBoundToOrder() public {
        bytes32 digest = app.policyDigest(policy);
        bytes memory first = _sign(SPONSOR_A, digest);
        bytes memory second = _sign(SPONSOR_B, digest);
        vm.expectRevert(IOneMore.InvalidSignature.selector);
        app.createRound(policy, first, first);
        vm.expectRevert(IOneMore.InvalidSignature.selector);
        app.createRound(policy, second, first);
        policy.priorityHash = keccak256("edited");
        vm.expectRevert(IOneMore.InvalidSignature.selector);
        app.createRound(policy, first, second);
    }

    function testDomainSeparatesContractAndChain() public {
        OneMore other = OneMore(vm.deployCode("OneMore.sol:OneMore"));
        bytes32 digest = app.policyDigest(policy);
        bytes memory first = _sign(SPONSOR_A, digest);
        bytes memory second = _sign(SPONSOR_B, digest);
        vm.expectRevert(IOneMore.InvalidSignature.selector);
        other.createRound(policy, first, second);
        vm.chainId(block.chainid + 1);
        vm.expectRevert(IOneMore.InvalidSignature.selector);
        app.createRound(policy, first, second);
    }

    function testRejectsInvalidPoliciesBeforeSignatureChecks() public {
        policy.sponsorA = policy.sponsorB;
        _badPolicy();
        policy.sponsorA = vm.addr(SPONSOR_A);
        policy.allowSourceChanges = false;
        _badPolicy();
        policy.allowSourceChanges = true;
        policy.benefitInr = 1;
        _badPolicy();
        policy.benefitInr = 25_000;
        policy.fundRulesHash = keccak256("new terms");
        _badPolicy();
        policy.fundRulesHash = app.FUND_RULES_HASH();
        policy.registrationDeadline = policy.withdrawalDeadline;
        _badPolicy();
        policy.registrationDeadline = 1_800_000_000;
        _badPolicy();
    }

    function _badPolicy() private {
        vm.expectRevert(IOneMore.InvalidPolicy.selector);
        app.createRound(policy, "", "");
    }

    function testUnknownRoundAndApplicationCannotLookFunded() public {
        vm.expectRevert(IOneMore.UnknownRound.selector);
        app.getReceipt(ROUND, ids[3]);
        _create();
        IOneMore.Receipt memory r = app.getReceipt(ROUND, ids[3]);
        assert(!r.included && r.rank == 0);
        assert(
            r.currentStatus == IOneMore.Status.Unknown && r.openingStatus == IOneMore.Status.Unknown
        );
        assert(r.currentFund == NONE && r.openingFund == NONE);
        _register(_signed(4));
        r = app.getReceipt(ROUND, ids[3]);
        assert(r.included && r.rank == 4 && r.currentStatus == IOneMore.Status.Included);
        assert(r.currentFund == NONE && r.openingFund == NONE);
        (uint8 yes, uint8 no) = app.getEvidence(ROUND, 4);
        assert(yes == 1 && no == 8);
    }

    function testOnlyCoordinatorMaySetUpAndNoRoundOverwrite() public {
        address stranger = vm.addr(7);
        vm.prank(stranger);
        vm.expectRevert(IOneMore.Unauthorized.selector);
        app.createRound(policy, "", "");
        _create();
        vm.expectRevert(IOneMore.RoundExists.selector);
        app.createRound(policy, "", "");
        Signed memory data = _signed(1);
        vm.prank(stranger);
        vm.expectRevert(IOneMore.Unauthorized.selector);
        _register(data);
        vm.prank(stranger);
        vm.expectRevert(IOneMore.Unauthorized.selector);
        app.freeze(ROUND);
        (IOneMore.Decision memory initial, IOneMore.Alternative[] memory alts) = _lists();
        vm.prank(stranger);
        vm.expectRevert(IOneMore.Unauthorized.selector);
        app.openOffers(ROUND, initial, alts);
    }

    function testRejectWrongSignerAndMalformedSignatures() public {
        _create();
        Signed memory data = _signed(1);
        data.issuerSignature = _sign(SPONSOR_A, app.credentialDigest(data.credential));
        vm.expectRevert(IOneMore.InvalidSignature.selector);
        _register(data);
        data = _signed(1);
        data.consent = _sign(2, app.consentDigest(app.credentialDigest(data.credential), data.mask));
        vm.expectRevert(IOneMore.InvalidSignature.selector);
        _register(data);
        data.consent = hex"1234";
        vm.expectRevert(abi.encodeWithSelector(ECDSA.ECDSAInvalidSignatureLength.selector, 2));
        _register(data);
    }

    function testRejectChangedAnswerSaltFundAndRepeatedOpening() public {
        _create();
        Signed memory data = _signed(4);
        data.openings[0].eligible = false;
        vm.expectRevert(IOneMore.InvalidOpening.selector);
        _register(data);
        data = _signed(4);
        data.openings[0].salt = bytes32(uint256(1));
        vm.expectRevert(IOneMore.InvalidOpening.selector);
        _register(data);
        data = _signed(4);
        data.openings[0].fund = 1;
        vm.expectRevert(IOneMore.InvalidOpening.selector);
        _register(data);
        data = _signed(4);
        data.openings[0] = data.openings[1];
        vm.expectRevert(IOneMore.InvalidOpening.selector);
        _register(data);
        assert(app.getRound(ROUND).registered == 0);
    }

    function testConsentRequiresExactSetAndCredential() public {
        _create();
        Signed memory data = _signed(4);
        data.mask = 1;
        vm.expectRevert(IOneMore.InvalidSignature.selector);
        _register(data);
        _resign(data);
        vm.expectRevert(IOneMore.ConsentMismatch.selector);
        _register(data);
        data = _signed(4);
        data.mask = 15;
        _resign(data);
        vm.expectRevert(IOneMore.ConsentMismatch.selector);
        _register(data);
        data = _signed(4);
        data.credential.commitments[2] = keccak256("edited unopened answer");
        vm.expectRevert(IOneMore.InvalidSignature.selector);
        _register(data);
    }

    function testCannotReplayAgainstDifferentPolicyOrRound() public {
        _create();
        Signed memory data = _signed(1);
        policy.roundId = keccak256("different round");
        _create();
        data.credential.roundId = policy.roundId;
        vm.expectRevert(IOneMore.InvalidCredential.selector);
        _register(data);
        data.credential.policyHash = app.policyDigest(policy);
        vm.expectRevert(IOneMore.InvalidSignature.selector);
        _register(data);
        _resign(data);
        vm.expectRevert(IOneMore.InvalidOpening.selector);
        _register(data);
    }

    function testRejectDuplicateRankHolderAndApplication() public {
        _create();
        _register(_signed(1));
        Signed memory data = _signed(2);
        data.credential.rank = 1;
        vm.expectRevert(IOneMore.DuplicateRank.selector);
        _register(data);
        data = _signed(2);
        data.credential.holder = vm.addr(1);
        vm.expectRevert(IOneMore.DuplicateHolder.selector);
        _register(data);
        data = _signed(2);
        data.credential.applicationId = ids[0];
        vm.expectRevert(IOneMore.DuplicateApplication.selector);
        _register(data);
    }

    function testRegistrationDeadlineAndExpiry() public {
        _create();
        Signed memory data = _signed(1);
        data.credential.expiresAt--;
        _resign(data);
        vm.expectRevert(IOneMore.CredentialExpiresEarly.selector);
        _register(data);
        vm.warp(policy.registrationDeadline);
        vm.expectRevert(IOneMore.WindowClosed.selector);
        _register(data);
        vm.expectRevert(IOneMore.WindowClosed.selector);
        app.freeze(ROUND);
    }

    function testRejectPartialOrDifferentRoster() public {
        _create();
        vm.expectRevert(IOneMore.IncompleteRoster.selector);
        app.freeze(ROUND);
        (ids[0], ids[1]) = (ids[1], ids[0]);
        _registerAll();
        vm.expectRevert(IOneMore.PriorityMismatch.selector);
        app.freeze(ROUND);
    }

    function testFreezePreventsEditsAndLateOpening() public {
        _freeze();
        Signed memory data = _signed(4);
        vm.expectRevert(IOneMore.WrongPhase.selector);
        _register(data);
        vm.expectRevert(IOneMore.WrongPhase.selector);
        app.freeze(ROUND);
        vm.expectRevert(IOneMore.WrongPhase.selector);
        app.getDecision(ROUND, 0);
        vm.warp(policy.registrationDeadline);
        (IOneMore.Decision memory initial, IOneMore.Alternative[] memory alts) = _lists();
        vm.expectRevert(IOneMore.WindowClosed.selector);
        app.openOffers(ROUND, initial, alts);
    }
}
