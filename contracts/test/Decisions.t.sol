// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {RoundHarness} from "./RoundHarness.sol";
import {IOneMore} from "../src/IOneMore.sol";

contract DecisionsTest is RoundHarness {
    function testUnknownAnswerNeverCountsAsNo() public {
        for (uint8 i; i < 4; ++i) {
            policy.roundId = keccak256(abi.encode("missing first-year exclusion", i));
            masks[i] ^= 8;
            _freeze();
            masks[i] ^= 8;
            (IOneMore.Decision memory initial, IOneMore.Alternative[] memory alts) = _lists();
            vm.expectRevert(abi.encodeWithSelector(IOneMore.InvalidShortage.selector, 4));
            app.openOffers(policy.roundId, initial, alts);
        }
    }

    function testFuzzOnlyFourPersonWitnessIsValid(uint8 witness) public {
        _freeze();
        (IOneMore.Decision memory initial, IOneMore.Alternative[] memory alts) = _lists();
        initial.shortages[3] = witness;
        if (witness != 15) {
            vm.expectRevert(abi.encodeWithSelector(IOneMore.InvalidShortage.selector, 4));
        }
        app.openOffers(ROUND, initial, alts);
    }

    function testMissingPositiveEvidenceInOneAlternativeRollsBackEveryList() public {
        masks[0] ^= 2; // Engineering is required only in the Arjun and Isha alternatives.
        _freeze();
        (IOneMore.Decision memory initial, IOneMore.Alternative[] memory alts) = _lists();
        vm.expectRevert(abi.encodeWithSelector(IOneMore.UnprovenAward.selector, 1));
        app.openOffers(ROUND, initial, alts);
        assert(app.getRound(ROUND).phase == IOneMore.Phase.Frozen);
        assert(app.getReceipt(ROUND, ids[0]).currentFund == NONE);
        vm.expectRevert(IOneMore.WrongPhase.selector);
        app.getDecision(ROUND, 0);
    }

    function testRepeatedFundAndUnprovenAwardRevert() public {
        _freeze();
        (IOneMore.Decision memory initial, IOneMore.Alternative[] memory alts) = _lists();
        initial.funds[1] = 0;
        vm.expectRevert(abi.encodeWithSelector(IOneMore.RepeatedFund.selector, 0));
        app.openOffers(ROUND, initial, alts);
        initial.funds[1] = 3;
        vm.expectRevert(abi.encodeWithSelector(IOneMore.UnprovenAward.selector, 2));
        app.openOffers(ROUND, initial, alts);
        initial.funds[1] = 4;
        vm.expectRevert(abi.encodeWithSelector(IOneMore.InvalidAssignment.selector, 2));
        app.openOffers(ROUND, initial, alts);
    }

    function testCannotSkipRankOrCiteLowerRankedApplicant() public {
        _freeze();
        (IOneMore.Decision memory initial, IOneMore.Alternative[] memory alts) = _lists();
        initial.funds[0] = NONE;
        initial.funds[3] = 0;
        initial.shortages[3] = 0;
        initial.shortages[0] = 15;
        vm.expectRevert(abi.encodeWithSelector(IOneMore.InvalidShortage.selector, 1));
        app.openOffers(ROUND, initial, alts);
        initial.shortages[0] = 1;
        vm.expectRevert(abi.encodeWithSelector(IOneMore.InvalidShortage.selector, 1));
        app.openOffers(ROUND, initial, alts);
    }

    function testCannotDropAContinuingRecipientOrReinstateDeparture() public {
        _freeze();
        (IOneMore.Decision memory initial, IOneMore.Alternative[] memory alts) = _lists();
        alts[2].decision.funds[1] = NONE;
        vm.expectRevert(abi.encodeWithSelector(IOneMore.DroppedRecipient.selector, 2));
        app.openOffers(ROUND, initial, alts);
        alts[2].decision.funds[1] = 2;
        alts[2].decision.funds[2] = 2;
        vm.expectRevert(abi.encodeWithSelector(IOneMore.InvalidExit.selector, 3));
        app.openOffers(ROUND, initial, alts);
    }

    function testAllAndOnlyOriginalRecipientsNeedOneAlternative() public {
        _freeze();
        (IOneMore.Decision memory initial, IOneMore.Alternative[] memory alts) = _lists();
        IOneMore.Alternative[] memory shortList = new IOneMore.Alternative[](3);
        for (uint8 i; i < 3; ++i) {
            shortList[i] = alts[i];
        }
        vm.expectRevert(IOneMore.MissingAlternative.selector);
        app.openOffers(ROUND, initial, shortList);
        alts[3].exitRank = 1;
        vm.expectRevert(abi.encodeWithSelector(IOneMore.InvalidExit.selector, 1));
        app.openOffers(ROUND, initial, alts);
        alts[3].exitRank = 4;
        vm.expectRevert(abi.encodeWithSelector(IOneMore.InvalidExit.selector, 4));
        app.openOffers(ROUND, initial, alts);
        alts[3].exitRank = 0;
        vm.expectRevert(abi.encodeWithSelector(IOneMore.InvalidExit.selector, 0));
        app.openOffers(ROUND, initial, alts);
        alts[3].exitRank = 6;
        vm.expectRevert(abi.encodeWithSelector(IOneMore.InvalidExit.selector, 6));
        app.openOffers(ROUND, initial, alts);
    }

    function testWrongExitBindingAndInvalidLastListAreAtomic() public {
        _freeze();
        (IOneMore.Decision memory initial, IOneMore.Alternative[] memory alts) = _lists();
        alts[0].exitRank = 2;
        vm.expectRevert(abi.encodeWithSelector(IOneMore.DroppedRecipient.selector, 1));
        app.openOffers(ROUND, initial, alts);
        alts[0].exitRank = 1;
        alts[3].decision.shortages[3] = 0;
        vm.expectRevert(abi.encodeWithSelector(IOneMore.InvalidShortage.selector, 4));
        app.openOffers(ROUND, initial, alts);
        assert(app.getRound(ROUND).phase == IOneMore.Phase.Frozen);
        alts[3].decision.shortages[3] = 15;
        app.openOffers(ROUND, initial, alts);
        vm.expectRevert(IOneMore.WrongPhase.selector);
        app.openOffers(ROUND, initial, alts);
        vm.expectRevert(abi.encodeWithSelector(IOneMore.InvalidExit.selector, 4));
        app.getDecision(ROUND, 4);
    }

    function testEveryExitActivatesOnlyItsApprovedDecision() public {
        (IOneMore.Decision memory initial, IOneMore.Alternative[] memory alts) = _lists();
        for (uint8 i; i < 4; ++i) {
            policy.roundId = keccak256(abi.encode("separate round", i));
            _open();
            uint8 rank = alts[i].exitRank;
            _exit(rank);
            IOneMore.RoundInfo memory info = app.getRound(policy.roundId);
            assert(info.phase == IOneMore.Phase.Final && info.exitRank == rank);
            for (uint8 k; k < 5; ++k) {
                IOneMore.Receipt memory v = app.getReceipt(policy.roundId, ids[k]);
                assert(v.included && v.rank == k + 1 && v.phase == IOneMore.Phase.Final);
                assert(
                    v.openingFund == initial.funds[k] && v.currentFund == alts[i].decision.funds[k]
                );
                if (k + 1 == rank) {
                    assert(
                        v.currentStatus == IOneMore.Status.Withdrawn
                            && v.reason == IOneMore.Reason.Withdrawn
                    );
                } else if (v.currentFund == NONE) {
                    assert(
                        v.currentStatus == IOneMore.Status.Waitlisted
                            && v.reason == IOneMore.Reason.Shortage
                    );
                } else {
                    assert(v.currentStatus == IOneMore.Status.Offered);
                    if (v.openingFund == NONE) {
                        assert(v.reason == IOneMore.Reason.Promoted);
                    } else if (v.openingFund != v.currentFund) {
                        assert(v.reason == IOneMore.Reason.Reassigned);
                    } else {
                        assert(v.reason == IOneMore.Reason.None);
                    }
                }
            }
        }
    }

    function testWrongWalletWaitlistedWalletAndSecondExitRevert() public {
        _open();
        vm.expectRevert(IOneMore.NotRecipient.selector);
        app.withdraw(ROUND);
        address kabir = vm.addr(4);
        vm.prank(kabir);
        vm.expectRevert(IOneMore.NotRecipient.selector);
        app.withdraw(ROUND);
        _exit(3);
        address meera = vm.addr(1);
        vm.prank(meera);
        vm.expectRevert(IOneMore.WrongPhase.selector);
        app.withdraw(ROUND);
        vm.expectRevert(IOneMore.WrongPhase.selector);
        app.finalize(ROUND);
        assert(app.getRound(ROUND).exitRank == 3);
    }

    function testDeadlineIsExclusiveAndFinalizationPermissionless() public {
        _open();
        vm.warp(policy.withdrawalDeadline - 1);
        vm.expectRevert(IOneMore.WindowOpen.selector);
        app.finalize(ROUND);
        vm.warp(policy.withdrawalDeadline);
        address isha = vm.addr(3);
        vm.prank(isha);
        vm.expectRevert(IOneMore.WindowClosed.selector);
        app.withdraw(ROUND);
        vm.prank(vm.addr(77));
        app.finalize(ROUND);
        IOneMore.RoundInfo memory info = app.getRound(ROUND);
        assert(info.phase == IOneMore.Phase.Final && info.exitRank == 0);
        for (uint8 i; i < 5; ++i) {
            IOneMore.Receipt memory r = app.getReceipt(ROUND, ids[i]);
            assert(r.openingFund == r.currentFund && r.openingStatus == r.currentStatus);
        }
        vm.expectRevert(IOneMore.WrongPhase.selector);
        app.finalize(ROUND);
    }

    function testLastSecondExitAndRoundIsolation() public {
        _open();
        policy.roundId = keccak256("second round");
        _open();
        vm.warp(policy.withdrawalDeadline - 1);
        _exit(3);
        assert(app.getReceipt(ROUND, ids[3]).currentFund == NONE);
        assert(app.getRound(ROUND).phase == IOneMore.Phase.Open);
        assert(app.getReceipt(policy.roundId, ids[3]).currentFund == 0);
    }
}
