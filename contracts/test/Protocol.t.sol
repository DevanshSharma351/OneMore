// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import {IOneMore} from "../src/IOneMore.sol";
import {OneMore} from "../src/OneMore.sol";

interface FixtureVm {
    function readFile(string calldata) external view returns (string memory);
    function parseJsonBytes(string calldata, string calldata) external pure returns (bytes memory);
    function parseJsonBytes32(string calldata, string calldata) external pure returns (bytes32);
    function parseJsonUint(string calldata, string calldata) external pure returns (uint256);
    function parseJsonType(string calldata, string calldata, string calldata)
        external
        pure
        returns (bytes memory);
    function parseJsonTypeArray(string calldata, string calldata, string calldata)
        external
        pure
        returns (bytes memory);
    function warp(uint256) external;
}

/// @dev Test-only domain adapter for the fixed signing address in the offline vector.
/// Normal deployments always use the contract's own address and actual chain ID.
contract VectorDomain is OneMore {
    bytes32 private constant DOMAIN = keccak256(
        abi.encode(
            keccak256(
                "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"
            ),
            keccak256("OneMore"),
            keccak256("1"),
            uint256(31_337),
            address(1)
        )
    );

    function _hashTypedDataV4(bytes32 structHash) internal pure override returns (bytes32) {
        return MessageHashUtils.toTypedDataHash(DOMAIN, structHash);
    }
}

contract ProtocolTest {
    FixtureVm private constant vm =
        FixtureVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    function testSignedV1ExampleIsAcceptedBySolidity() public {
        string memory json = vm.readFile("../packages/shared/examples/v1.json");
        vm.warp(vm.parseJsonUint(json, ".asOf"));
        OneMore app = new VectorDomain();
        IOneMore.Policy memory p = abi.decode(
            vm.parseJsonType(
                json,
                ".policy",
                "Policy(bytes32 roundId,address issuer,address sponsorA,address sponsorB,bytes32 priorityHash,bytes32 fundRulesHash,uint32 benefitInr,bool allowSourceChanges,uint64 registrationDeadline,uint64 withdrawalDeadline)"
            ),
            (IOneMore.Policy)
        );
        assert(app.policyDigest(p) == vm.parseJsonBytes32(json, ".expected.policyHash"));
        app.createRound(
            p, vm.parseJsonBytes(json, ".approvalA"), vm.parseJsonBytes(json, ".approvalB")
        );

        IOneMore.Credential memory c = abi.decode(
            vm.parseJsonType(
                json,
                ".registration.credential",
                "Credential(bytes32 roundId,bytes32 policyHash,bytes32 applicationId,address holder,uint8 rank,uint64 expiresAt,bytes32[4] commitments)"
            ),
            (IOneMore.Credential)
        );
        bytes32 digest = app.credentialDigest(c);
        assert(digest == vm.parseJsonBytes32(json, ".expected.credentialDigest"));
        uint8 mask = uint8(vm.parseJsonUint(json, ".registration.publicMask"));
        assert(
            app.consentDigest(digest, mask) == vm.parseJsonBytes32(json, ".expected.consentDigest")
        );
        IOneMore.Opening[] memory openings = abi.decode(
            vm.parseJsonTypeArray(
                json, ".registration.openings", "Opening(uint8 fund,bool eligible,bytes32 salt)"
            ),
            (IOneMore.Opening[])
        );
        app.register(
            c,
            vm.parseJsonBytes(json, ".registration.issuerSignature"),
            mask,
            vm.parseJsonBytes(json, ".registration.consent"),
            openings
        );
        IOneMore.Receipt memory receipt = app.getReceipt(p.roundId, c.applicationId);
        assert(
            receipt.included && receipt.rank == 4
                && receipt.currentStatus == IOneMore.Status.Included
        );
        (uint8 yes, uint8 no) = app.getEvidence(p.roundId, 4);
        assert(yes == 1 && no == 8);
    }
}
