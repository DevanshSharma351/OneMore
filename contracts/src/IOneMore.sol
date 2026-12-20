// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

/// @notice Five ranked applications, four equal waivers and at most one withdrawal.
/// @dev Funds are 0..3. A missing award is always 255, including on an unknown receipt.
interface IOneMore {
    enum Status {
        Unknown,
        Included,
        Waitlisted,
        Offered,
        Withdrawn
    }
    enum Phase {
        Registering,
        Frozen,
        Open,
        Final
    }
    enum Reason {
        None,
        Shortage,
        Withdrawn,
        Promoted,
        Reassigned
    }

    struct Policy {
        bytes32 roundId;
        address issuer;
        address sponsorA;
        address sponsorB;
        bytes32 priorityHash;
        bytes32 fundRulesHash;
        uint32 benefitInr;
        bool allowSourceChanges;
        uint64 registrationDeadline;
        uint64 withdrawalDeadline;
    }

    struct Credential {
        bytes32 roundId;
        bytes32 policyHash;
        bytes32 applicationId;
        address holder;
        uint8 rank;
        uint64 expiresAt;
        bytes32[4] commitments;
    }

    struct Opening {
        uint8 fund;
        bool eligible;
        bytes32 salt;
    }

    /// @dev Indexed by rank minus one. A shortage is a rank bitset, including the excluded rank.
    struct Decision {
        uint8[5] funds;
        uint8[5] shortages;
    }

    struct Alternative {
        uint8 exitRank;
        Decision decision;
    }

    struct Receipt {
        bool included;
        uint8 rank;
        Status openingStatus;
        uint8 openingFund;
        Status currentStatus;
        uint8 currentFund;
        Reason reason;
        Phase phase;
    }

    struct RoundInfo {
        bytes32 policyHash;
        address issuer;
        uint64 registrationDeadline;
        uint64 withdrawalDeadline;
        Phase phase;
        uint8 registered;
        uint8 exitRank;
    }

    error Unauthorized();
    error UnknownRound();
    error RoundExists();
    error InvalidPolicy();
    error InvalidSignature();
    error WrongPhase();
    error WindowClosed();
    error WindowOpen();
    error InvalidCredential();
    error CredentialExpiresEarly();
    error DuplicateRank();
    error DuplicateHolder();
    error DuplicateApplication();
    error InvalidOpening();
    error ConsentMismatch();
    error IncompleteRoster();
    error PriorityMismatch();
    error InvalidAssignment(uint8 rank);
    error RepeatedFund(uint8 fund);
    error UnprovenAward(uint8 rank);
    error InvalidShortage(uint8 rank);
    error InvalidExit(uint8 rank);
    error DroppedRecipient(uint8 rank);
    error MissingAlternative();
    error NotRecipient();

    event RoundCreated(bytes32 indexed roundId, bytes32 indexed policyHash, Policy policy);
    event Registered(
        bytes32 indexed roundId,
        bytes32 indexed applicationId,
        uint8 rank,
        bytes32 credentialDigest,
        uint8 yesMask,
        uint8 noMask
    );
    event RoundFrozen(bytes32 indexed roundId);
    event DecisionApproved(bytes32 indexed roundId, uint8 indexed exitRank, Decision decision);
    event OffersOpened(bytes32 indexed roundId);
    event Withdrawn(bytes32 indexed roundId, bytes32 indexed applicationId, uint8 rank);
    event Finalized(bytes32 indexed roundId, uint8 exitRank);
    event ReceiptUpdated(
        bytes32 indexed roundId,
        bytes32 indexed applicationId,
        Status status,
        uint8 fund,
        Reason reason,
        Phase phase
    );

    function createRound(Policy calldata policy, bytes calldata approvalA, bytes calldata approvalB)
        external;
    function register(
        Credential calldata credential,
        bytes calldata issuerSignature,
        uint8 publicMask,
        bytes calldata consent,
        Opening[] calldata openings
    ) external;
    function freeze(bytes32 roundId) external;
    function openOffers(
        bytes32 roundId,
        Decision calldata initial,
        Alternative[] calldata alternatives
    ) external;
    function withdraw(bytes32 roundId) external;
    function finalize(bytes32 roundId) external;
    function getRound(bytes32 roundId) external view returns (RoundInfo memory);
    function getReceipt(bytes32 roundId, bytes32 applicationId)
        external
        view
        returns (Receipt memory);
    function getDecision(bytes32 roundId, uint8 exitRank) external view returns (Decision memory);
    function getEvidence(bytes32 roundId, uint8 rank)
        external
        view
        returns (uint8 yesMask, uint8 noMask);
}
