// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {IOneMore} from "./IOneMore.sol";

uint8 constant NO_FUND = type(uint8).max;

/// @dev Five array slots fix each applicant to one rank. A bit in a fund mask
/// means fund f, while a bit in a shortage witness means rank r = bit index + 1.
library DecisionVerifier {
    struct Evidence {
        uint8[5] yes;
        uint8[5] no;
    }

    function check(
        Evidence memory evidence,
        IOneMore.Decision calldata decision,
        uint8 exitRank,
        uint8 originalRecipients
    ) internal pure returns (uint8 recipients) {
        uint8 used = 0;
        for (uint8 i; i < 5; ++i) {
            uint8 rank = i + 1;
            uint8 rankBit = uint8(1) << i;
            uint8 fund = decision.funds[i];
            uint8 witness = decision.shortages[i];
            if (rank == exitRank) {
                if (fund != NO_FUND || witness != 0) revert IOneMore.InvalidExit(rank);
            } else if (fund == NO_FUND) {
                if ((originalRecipients & rankBit) != 0) revert IOneMore.DroppedRecipient(rank);
                _checkShortage(evidence.no, witness, rankBit, recipients, rank);
            } else {
                if (fund >= 4 || witness != 0) revert IOneMore.InvalidAssignment(rank);
                uint8 fundBit = uint8(1) << fund;
                if ((used & fundBit) != 0) revert IOneMore.RepeatedFund(fund);
                if ((evidence.yes[i] & fundBit) == 0) revert IOneMore.UnprovenAward(rank);
                used |= fundBit;
                recipients |= rankBit;
            }
        }
    }

    /// @dev A Hall shortage proves the applicant cannot join even if every
    /// unopened answer is yes. Only higher-ranked actual recipients may witness.
    function _checkShortage(
        uint8[5] memory negatives,
        uint8 witness,
        uint8 self,
        uint8 earlierRecipients,
        uint8 rank
    ) private pure {
        if ((witness & self) == 0 || (witness & ~(earlierRecipients | self)) != 0) {
            revert IOneMore.InvalidShortage(rank);
        }
        uint8 possible = 0;
        for (uint8 i; i < 5; ++i) {
            if ((witness & (uint8(1) << i)) != 0) possible |= 15 & ~negatives[i];
        }
        if (_count(witness) <= _count(possible)) revert IOneMore.InvalidShortage(rank);
    }

    function _count(uint8 bits) private pure returns (uint8 n) {
        while (bits != 0) {
            bits &= bits - 1;
            ++n;
        }
    }
}
