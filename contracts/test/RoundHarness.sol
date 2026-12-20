// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {IOneMore} from "../src/IOneMore.sol";
import {OneMore} from "../src/OneMore.sol";

interface Vm {
    function addr(uint256 key) external pure returns (address);
    function sign(uint256 key, bytes32 digest) external pure returns (uint8, bytes32, bytes32);
    function prank(address sender) external;
    function warp(uint256 timestamp) external;
    function expectRevert(bytes4 errorSelector) external;
    function expectRevert(bytes calldata errorData) external;
    function chainId(uint256 chainId) external;
    function deployCode(string calldata artifact) external returns (address);
}

/// @dev Ephemeral identities for Forge tests only. No broadcast scripts use these.
abstract contract RoundHarness {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    bytes32 internal constant ROUND = keccak256("round");
    bytes32 internal constant ANSWER_TYPEHASH = keccak256(
        "Answer(bytes32 roundId,bytes32 applicationId,uint8 fund,bool eligible,bytes32 salt)"
    );
    uint8 internal constant NONE = 255;
    uint256 internal constant ISSUER = 101;
    uint256 internal constant SPONSOR_A = 102;
    uint256 internal constant SPONSOR_B = 103;

    OneMore internal app;
    IOneMore.Policy internal policy;
    bytes32[5] internal ids;
    uint8[5] internal full = [3, 7, 5, 1, 9];
    uint8[5] internal masks = [11, 14, 12, 9, 8];

    struct Signed {
        IOneMore.Credential credential;
        bytes issuerSignature;
        uint8 mask;
        bytes consent;
        IOneMore.Opening[] openings;
    }

    function setUp() public virtual {
        vm.warp(1_800_000_000);
        app = OneMore(vm.deployCode("OneMore.sol:OneMore"));
        for (uint8 i; i < 5; ++i) {
            ids[i] = keccak256(abi.encode("test application", i));
        }
        policy = IOneMore.Policy({
            roundId: ROUND,
            issuer: vm.addr(ISSUER),
            sponsorA: vm.addr(SPONSOR_A),
            sponsorB: vm.addr(SPONSOR_B),
            priorityHash: keccak256(abi.encode(ids)),
            fundRulesHash: app.FUND_RULES_HASH(),
            benefitInr: 25_000,
            allowSourceChanges: true,
            registrationDeadline: 1_800_003_600,
            withdrawalDeadline: 1_800_086_400
        });
    }

    function _sign(uint256 key, bytes32 digest) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        return abi.encodePacked(r, s, v);
    }

    function _create() internal {
        bytes32 digest = app.policyDigest(policy);
        app.createRound(policy, _sign(SPONSOR_A, digest), _sign(SPONSOR_B, digest));
    }

    function _signed(uint8 rank) internal view returns (Signed memory data) {
        IOneMore.Credential memory c;
        c.roundId = policy.roundId;
        c.policyHash = app.policyDigest(policy);
        c.applicationId = ids[rank - 1];
        c.holder = vm.addr(rank);
        c.rank = rank;
        c.expiresAt = policy.withdrawalDeadline;
        data.mask = masks[rank - 1];
        uint8 count;
        for (uint8 f; f < 4; ++f) {
            if ((data.mask & (uint8(1) << f)) != 0) ++count;
        }
        data.openings = new IOneMore.Opening[](count);
        uint8 index;
        for (uint8 f; f < 4; ++f) {
            bool eligible = (full[rank - 1] & (uint8(1) << f)) != 0;
            // Deterministic inputs only in this non-broadcast unit test.
            bytes32 salt = keccak256(abi.encode("synthetic answer", rank, f));
            c.commitments[f] = keccak256(
                abi.encode(ANSWER_TYPEHASH, c.roundId, c.applicationId, f, eligible, salt)
            );
            if ((data.mask & (uint8(1) << f)) != 0) {
                data.openings[index++] = IOneMore.Opening(f, eligible, salt);
            }
        }
        data.credential = c;
        _resign(data);
    }

    function _resign(Signed memory data) internal view {
        bytes32 digest = app.credentialDigest(data.credential);
        data.issuerSignature = _sign(ISSUER, digest);
        data.consent = _sign(data.credential.rank, app.consentDigest(digest, data.mask));
    }

    function _register(Signed memory data) internal {
        app.register(data.credential, data.issuerSignature, data.mask, data.consent, data.openings);
    }

    function _registerAll() internal {
        // Reverse submission order to catch reliance on insertion order.
        for (uint8 rank = 5; rank > 0; --rank) {
            _register(_signed(rank));
        }
    }

    function _freeze() internal {
        _create();
        _registerAll();
        app.freeze(policy.roundId);
    }

    function _lists()
        internal
        pure
        returns (IOneMore.Decision memory initial, IOneMore.Alternative[] memory alts)
    {
        initial.funds = [0, 1, 2, NONE, 3];
        initial.shortages[3] = 15;
        alts = new IOneMore.Alternative[](4);
        alts[0].exitRank = 1;
        alts[0].decision.funds = [NONE, 1, 2, 0, 3];
        alts[1].exitRank = 2;
        alts[1].decision.funds = [1, NONE, 2, 0, 3];
        alts[2].exitRank = 3;
        alts[2].decision.funds = [1, 2, NONE, 0, 3];
        alts[3].exitRank = 5;
        alts[3].decision.funds = [0, 1, 2, NONE, NONE];
        alts[3].decision.shortages[3] = 15;
    }

    function _open() internal {
        _freeze();
        (IOneMore.Decision memory initial, IOneMore.Alternative[] memory alts) = _lists();
        app.openOffers(policy.roundId, initial, alts);
    }

    function _exit(uint8 rank) internal {
        address recipient = vm.addr(rank);
        vm.prank(recipient);
        app.withdraw(policy.roundId);
    }
}
