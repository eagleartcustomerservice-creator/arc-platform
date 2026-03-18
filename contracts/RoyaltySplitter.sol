// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title RoyaltySplitter
 * @notice Simple payment splitter for ERC2981 royalty distribution
 * @dev Self-contained implementation (PaymentSplitter was removed in OpenZeppelin v5)
 *
 * Purpose:
 * - Splits royalty payments between artist and platform
 * - Can be used as ERC2981 royaltyReceiver address
 * - Payees call release() to withdraw their accumulated shares
 *
 * Usage:
 * 1. Deploy with artist + platform addresses and their shares
 * 2. Set this contract as royaltyReceiver in ArcMasterworks
 * 3. Marketplaces pay royalties to this address
 * 4. Artist and platform call release() to withdraw their shares
 *
 * Example:
 * - Artist: 70% (shares: 70)
 * - Platform: 30% (shares: 30)
 * - Total royalty: 10% of sale price
 * - Artist receives: 7% of sale price
 * - Platform receives: 3% of sale price
 */
contract RoyaltySplitter {
    event PaymentReceived(address from, uint256 amount);
    event PaymentReleased(address to, uint256 amount);

    uint256 private _totalShares;
    uint256 private _totalReleased;

    mapping(address => uint256) private _shares;
    mapping(address => uint256) private _released;
    address[] private _payees;

    /**
     * @notice Constructor
     * @param payees Array of payee addresses [artist, platform]
     * @param shares_ Array of shares [70, 30] for 70/30 split
     */
    constructor(address[] memory payees, uint256[] memory shares_) payable {
        require(payees.length == shares_.length, "PAYEES_SHARES_MISMATCH");
        require(payees.length > 0, "NO_PAYEES");

        for (uint256 i = 0; i < payees.length; i++) {
            _addPayee(payees[i], shares_[i]);
        }
    }

    /**
     * @notice Accept native currency payments
     */
    receive() external payable {
        emit PaymentReceived(msg.sender, msg.value);
    }

    /**
     * @notice Release accumulated funds to a payee
     * @param account The payee address to release funds to
     */
    function release(address payable account) public {
        require(_shares[account] > 0, "NOT_A_PAYEE");

        uint256 totalReceived = address(this).balance + _totalReleased;
        uint256 payment = (totalReceived * _shares[account]) / _totalShares - _released[account];

        require(payment > 0, "NO_PAYMENT_DUE");

        _released[account] += payment;
        _totalReleased += payment;

        (bool success, ) = account.call{value: payment}("");
        require(success, "TRANSFER_FAILED");

        emit PaymentReleased(account, payment);
    }

    /**
     * @notice Get total shares across all payees
     */
    function totalShares() public view returns (uint256) {
        return _totalShares;
    }

    /**
     * @notice Get total amount already released
     */
    function totalReleased() public view returns (uint256) {
        return _totalReleased;
    }

    /**
     * @notice Get shares for a specific payee
     */
    function shares(address account) public view returns (uint256) {
        return _shares[account];
    }

    /**
     * @notice Get amount already released to a specific payee
     */
    function released(address account) public view returns (uint256) {
        return _released[account];
    }

    /**
     * @notice Get payee address at index
     */
    function payee(uint256 index) public view returns (address) {
        return _payees[index];
    }

    /**
     * @notice Get number of payees
     */
    function payeeCount() public view returns (uint256) {
        return _payees.length;
    }

    /**
     * @dev Add a new payee with their share
     */
    function _addPayee(address account, uint256 shares_) private {
        require(account != address(0), "ZERO_ADDRESS");
        require(shares_ > 0, "ZERO_SHARES");
        require(_shares[account] == 0, "DUPLICATE_PAYEE");

        _payees.push(account);
        _shares[account] = shares_;
        _totalShares += shares_;
    }
}
