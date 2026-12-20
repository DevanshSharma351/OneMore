// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Credentials} from "./Credentials.sol";
import {DecisionVerifier, NO_FUND} from "./DecisionVerifier.sol";

/// @notice Verifies scholarship decisions. No funds, token transfers or real student data.
contract OneMore is Credentials {
    struct Round {
        RoundInfo info;
        bytes32 priorityHash;
        bytes32[5] applications;
        mapping(bytes32 applicationId => uint8 rank) rankOf;
        mapping(address holder => uint8 rank) holderRank;
        DecisionVerifier.Evidence evidence;
        mapping(uint8 exitRank => Decision) decisions;
    }

    address public immutable coordinator = msg.sender;
    mapping(bytes32 roundId => Round) private rounds;

    modifier onlyCoordinator() {
        if (msg.sender != coordinator) revert Unauthorized();
        _;
    }

    function createRound(Policy calldata p, bytes calldata approvalA, bytes calldata approvalB)
        external
        onlyCoordinator
    {
        Round storage r = rounds[p.roundId];
        if (r.info.issuer != address(0)) revert RoundExists();
        bytes32 digest = _checkPolicy(p, approvalA, approvalB);
        r.info.policyHash = digest;
        r.info.issuer = p.issuer;
        r.info.registrationDeadline = p.registrationDeadline;
        r.info.withdrawalDeadline = p.withdrawalDeadline;
        r.priorityHash = p.priorityHash;
        emit RoundCreated(p.roundId, digest, p);
    }

    function register(
        Credential calldata c,
        bytes calldata issuerSignature,
        uint8 publicMask,
        bytes calldata consent,
        Opening[] calldata openings
    ) external onlyCoordinator {
        Round storage r = _setup(c.roundId, Phase.Registering);
        if (
            c.policyHash != r.info.policyHash || c.holder == address(0) || c.applicationId == 0
                || c.rank < 1 || c.rank > 5
        ) revert InvalidCredential();
        if (c.expiresAt < r.info.withdrawalDeadline) revert CredentialExpiresEarly();
        if (r.rankOf[c.applicationId] != 0) revert DuplicateApplication();
        if (r.holderRank[c.holder] != 0) revert DuplicateHolder();
        uint8 index = c.rank - 1;
        if (r.applications[index] != 0) revert DuplicateRank();

        bytes32 digest = credentialDigest(c);
        _checkSignature(r.info.issuer, digest, issuerSignature);
        _checkSignature(c.holder, consentDigest(digest, publicMask), consent);
        (uint8 yes, uint8 no) = _checkOpenings(c, publicMask, openings);

        r.applications[index] = c.applicationId;
        r.rankOf[c.applicationId] = c.rank;
        r.holderRank[c.holder] = c.rank;
        r.evidence.yes[index] = yes;
        r.evidence.no[index] = no;
        ++r.info.registered;

        emit Registered(c.roundId, c.applicationId, c.rank, digest, yes, no);
        emit ReceiptUpdated(
            c.roundId, c.applicationId, Status.Included, NO_FUND, Reason.None, Phase.Registering
        );
    }

    function freeze(bytes32 roundId) external onlyCoordinator {
        Round storage r = _setup(roundId, Phase.Registering);
        if (r.info.registered != 5) revert IncompleteRoster();
        if (keccak256(abi.encode(r.applications)) != r.priorityHash) revert PriorityMismatch();
        r.info.phase = Phase.Frozen;
        emit RoundFrozen(roundId);
    }

    /// @notice Each approved exit is tied to one opening recipient. All lists
    /// commit atomically, before a student can exercise the withdrawal right.
    function openOffers(
        bytes32 roundId,
        Decision calldata initial,
        Alternative[] calldata alternatives
    ) external onlyCoordinator {
        Round storage r = _setup(roundId, Phase.Frozen);
        DecisionVerifier.Evidence memory evidence = r.evidence;
        uint8 original = DecisionVerifier.check(evidence, initial, 0, 0);
        uint8 remaining = original;
        r.decisions[0] = initial;
        emit DecisionApproved(roundId, 0, initial);
        for (uint256 i; i < alternatives.length; ++i) {
            Alternative calldata a = alternatives[i];
            uint8 rank = a.exitRank;
            if (rank == 0 || rank > 5) revert InvalidExit(rank);
            uint8 bit = uint8(1) << (rank - 1);
            if ((remaining & bit) == 0) revert InvalidExit(rank);
            uint8 replacement = DecisionVerifier.check(evidence, a.decision, rank, original);
            r.decisions[rank] = a.decision;
            // Continuity guarantees that the only original recipient absent
            // from this replacement is the specified exit.
            remaining &= replacement;
            emit DecisionApproved(roundId, rank, a.decision);
        }
        if (remaining != 0) revert MissingAlternative();
        r.info.phase = Phase.Open;
        emit OffersOpened(roundId);
        _emitReceipts(r, roundId);
    }

    /// @notice No issuer, operator, or replacement proposal is needed from here on.
    function withdraw(bytes32 roundId) external {
        Round storage r = _round(roundId);
        if (r.info.phase != Phase.Open) revert WrongPhase();
        if (block.timestamp >= r.info.withdrawalDeadline) revert WindowClosed();
        uint8 rank = r.holderRank[msg.sender];
        if (rank == 0 || r.decisions[0].funds[rank - 1] == NO_FUND) revert NotRecipient();
        r.info.exitRank = rank;
        emit Withdrawn(roundId, r.applications[rank - 1], rank);
        _finalize(r, roundId);
    }

    /// @notice Anyone can seal the original decision at or after the deadline.
    function finalize(bytes32 roundId) external {
        Round storage r = _round(roundId);
        if (r.info.phase != Phase.Open) revert WrongPhase();
        if (block.timestamp < r.info.withdrawalDeadline) revert WindowOpen();
        _finalize(r, roundId);
    }

    function getRound(bytes32 roundId) external view returns (RoundInfo memory) {
        return _round(roundId).info;
    }

    function getReceipt(bytes32 roundId, bytes32 applicationId)
        external
        view
        returns (Receipt memory)
    {
        Round storage r = _round(roundId);
        return _receipt(r, r.rankOf[applicationId]);
    }

    function getDecision(bytes32 roundId, uint8 exitRank) external view returns (Decision memory) {
        Round storage r = _round(roundId);
        if (r.info.phase < Phase.Open) revert WrongPhase();
        if (exitRank > 5 || (exitRank != 0 && r.decisions[0].funds[exitRank - 1] == NO_FUND)) {
            revert InvalidExit(exitRank);
        }
        return r.decisions[exitRank];
    }

    function getEvidence(bytes32 roundId, uint8 rank)
        external
        view
        returns (uint8 yesMask, uint8 noMask)
    {
        Round storage r = _round(roundId);
        if (rank == 0 || rank > 5 || r.applications[rank - 1] == 0) revert InvalidCredential();
        return (r.evidence.yes[rank - 1], r.evidence.no[rank - 1]);
    }

    function _round(bytes32 roundId) private view returns (Round storage r) {
        r = rounds[roundId];
        if (r.info.issuer == address(0)) revert UnknownRound();
    }

    function _setup(bytes32 roundId, Phase expected) private view returns (Round storage r) {
        r = _round(roundId);
        if (r.info.phase != expected) revert WrongPhase();
        if (block.timestamp >= r.info.registrationDeadline) revert WindowClosed();
    }

    function _finalize(Round storage r, bytes32 roundId) private {
        r.info.phase = Phase.Final;
        emit Finalized(roundId, r.info.exitRank);
        _emitReceipts(r, roundId);
    }

    function _emitReceipts(Round storage r, bytes32 roundId) private {
        for (uint8 i; i < 5; ++i) {
            Receipt memory v = _receipt(r, i + 1);
            emit ReceiptUpdated(
                roundId, r.applications[i], v.currentStatus, v.currentFund, v.reason, v.phase
            );
        }
    }

    function _receipt(Round storage r, uint8 rank) private view returns (Receipt memory v) {
        v.phase = r.info.phase;
        v.openingFund = NO_FUND;
        v.currentFund = NO_FUND;
        if (rank == 0) return v;
        v.rank = rank;
        v.included = true;
        if (v.phase < Phase.Open) {
            v.openingStatus = Status.Included;
            v.currentStatus = Status.Included;
            return v;
        }
        v.openingFund = r.decisions[0].funds[rank - 1];
        v.openingStatus = v.openingFund == NO_FUND ? Status.Waitlisted : Status.Offered;
        uint8 exitRank = r.info.exitRank;
        v.currentFund = r.decisions[exitRank].funds[rank - 1];
        if (rank == exitRank) {
            v.currentStatus = Status.Withdrawn;
            v.reason = Reason.Withdrawn;
        } else if (v.currentFund == NO_FUND) {
            v.currentStatus = Status.Waitlisted;
            v.reason = Reason.Shortage;
        } else {
            v.currentStatus = Status.Offered;
            if (v.openingStatus == Status.Waitlisted) v.reason = Reason.Promoted;
            else if (v.openingFund != v.currentFund) v.reason = Reason.Reassigned;
        }
    }
}
