// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {IOneMore} from "./IOneMore.sol";

/// @dev EOA signatures only. Private presentations stay off chain.
/// A publication consent permits exactly the fund bits set by the holder.
abstract contract Credentials is IOneMore, EIP712 {
    bytes32 public constant FUND_RULES_HASH = keccak256(
        "OneMore/v1|0:General|1:Engineering|2:Hostel|3:First-year|capacity:1|priority:rank-ascending|benefit:equal|transfers:source-only"
    );

    bytes32 private constant POLICY_TYPEHASH = keccak256(
        "Policy(bytes32 roundId,address issuer,address sponsorA,address sponsorB,bytes32 priorityHash,bytes32 fundRulesHash,uint32 benefitInr,bool allowSourceChanges,uint64 registrationDeadline,uint64 withdrawalDeadline)"
    );
    bytes32 private constant CREDENTIAL_TYPEHASH = keccak256(
        "Credential(bytes32 roundId,bytes32 policyHash,bytes32 applicationId,address holder,uint8 rank,uint64 expiresAt,bytes32[4] commitments)"
    );
    bytes32 private constant CONSENT_TYPEHASH =
        keccak256("PublicationConsent(bytes32 credentialDigest,uint8 publicMask)");
    bytes32 private constant ANSWER_TYPEHASH = keccak256(
        "Answer(bytes32 roundId,bytes32 applicationId,uint8 fund,bool eligible,bytes32 salt)"
    );

    constructor() EIP712("OneMore", "1") {}

    function policyDigest(Policy calldata policy) public view returns (bytes32) {
        // The policy is a static tuple. Its ABI encoding is the inline EIP-712 field sequence.
        return _hashTypedDataV4(keccak256(abi.encode(POLICY_TYPEHASH, policy)));
    }

    function credentialDigest(Credential calldata c) public view returns (bytes32) {
        return _hashTypedDataV4(
            keccak256(
                abi.encode(
                    CREDENTIAL_TYPEHASH,
                    c.roundId,
                    c.policyHash,
                    c.applicationId,
                    c.holder,
                    c.rank,
                    c.expiresAt,
                    keccak256(abi.encode(c.commitments))
                )
            )
        );
    }

    function consentDigest(bytes32 digest, uint8 publicMask) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(CONSENT_TYPEHASH, digest, publicMask)));
    }

    function _checkSignature(address expected, bytes32 digest, bytes calldata signature)
        internal
        pure
    {
        (address signer, ECDSA.RecoverError err,) = ECDSA.tryRecoverCalldata(digest, signature);
        if (err != ECDSA.RecoverError.NoError || signer != expected) revert InvalidSignature();
    }

    function _checkPolicy(Policy calldata p, bytes calldata approvalA, bytes calldata approvalB)
        internal
        view
        returns (bytes32)
    {
        if (
            p.roundId == 0 || p.issuer == address(0) || p.sponsorA == address(0)
                || p.sponsorB == address(0) || p.sponsorA == p.sponsorB || p.sponsorA == p.issuer
                || p.sponsorB == p.issuer || p.priorityHash == 0
                || p.fundRulesHash != FUND_RULES_HASH || p.benefitInr != 25_000
                || !p.allowSourceChanges || p.registrationDeadline <= block.timestamp
                || p.withdrawalDeadline <= p.registrationDeadline
        ) revert InvalidPolicy();
        bytes32 digest = policyDigest(p);
        _checkSignature(p.sponsorA, digest, approvalA);
        _checkSignature(p.sponsorB, digest, approvalB);
        return digest;
    }

    function _checkOpenings(Credential calldata c, uint8 publicMask, Opening[] calldata openings)
        internal
        pure
        returns (uint8 yesMask, uint8 noMask)
    {
        if (openings.length > 4 || publicMask > 15) revert InvalidOpening();
        for (uint256 i; i < 4; ++i) {
            if (c.commitments[i] == 0) revert InvalidCredential();
        }
        for (uint256 i; i < openings.length; ++i) {
            Opening calldata o = openings[i];
            if (o.fund >= 4 || o.salt == 0) revert InvalidOpening();
            uint8 bit = uint8(1) << o.fund;
            if (((yesMask | noMask) & bit) != 0) revert InvalidOpening();
            bytes32 commitment = keccak256(
                abi.encode(ANSWER_TYPEHASH, c.roundId, c.applicationId, o.fund, o.eligible, o.salt)
            );
            if (commitment != c.commitments[o.fund]) revert InvalidOpening();
            if (o.eligible) yesMask |= bit;
            else noMask |= bit;
        }
        if ((yesMask | noMask) != publicMask) revert ConsentMismatch();
    }
}
