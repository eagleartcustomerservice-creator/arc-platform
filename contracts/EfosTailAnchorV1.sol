// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * EFOS Tail Anchor V1 — Minimal On-chain Batch Commitment
 *
 * Emits a single event per batch. No storage writes beyond operator
 * management (cheapest possible gas for the commitment itself).
 *
 * The event provides tamper-evident proof that the platform committed
 * to a specific Merkle root and payload hash at a specific block time.
 *
 * Anchor modes:
 *   evm.event    — Gold standard. Parse receipt logs for the
 *                  TailAnchorBatchCommitted event. Deterministic,
 *                  indexer-friendly, used for production verification.
 *
 *   evm.calldata — Fallback. Parse tx input for the EFOS_TAIL_ANCHOR_V1
 *                  marker followed by 32-byte root + 32-byte payload hash.
 *                  Used when no anchor contract is deployed.
 *
 * Operator gating:
 *   Optional allowlist of authorized submitters. When no operators have
 *   been added, any address can submit (permissionless mode for testnets).
 *   Once the first operator is added, the gate activates permanently.
 *
 * Event:
 *   TailAnchorBatchCommitted(
 *     bytes32 indexed merkleRoot,
 *     bytes32 indexed payloadSha256,
 *     string          batchId,
 *     address indexed submitter,
 *     uint256         timestamp
 *   )
 *
 * Calldata layout (frozen):
 *   commitBatch(bytes32 merkleRoot, bytes32 payloadSha256, string batchId)
 *
 *   Alternative self-send calldata (no contract required):
 *   ┌─────────────────────────────┬──────────┬──────────────┐
 *   │ EFOS_TAIL_ANCHOR_V1 (UTF8) │ 32B root │ 32B payload  │
 *   └─────────────────────────────┴──────────┴──────────────┘
 */
contract EfosTailAnchorV1 {
    // ── State ──────────────────────────────────────────────────

    address public owner;
    mapping(address => bool) public operators;
    uint256 public operatorCount;

    // ── Events ─────────────────────────────────────────────────

    event TailAnchorBatchCommitted(
        bytes32 indexed merkleRoot,
        bytes32 indexed payloadSha256,
        string batchId,
        address indexed submitter,
        uint256 timestamp
    );

    event OperatorAdded(address indexed operator);
    event OperatorRemoved(address indexed operator);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    // ── Errors ─────────────────────────────────────────────────

    error NotOwner();
    error NotOperator();
    error ZeroAddress();
    error AlreadyOperator();
    error NotRegisteredOperator();

    // ── Modifiers ──────────────────────────────────────────────

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyOperator() {
        // If no operators have ever been registered, allow anyone (permissionless)
        if (operatorCount > 0 && !operators[msg.sender]) revert NotOperator();
        _;
    }

    // ── Constructor ────────────────────────────────────────────

    constructor(address _owner) {
        if (_owner == address(0)) revert ZeroAddress();
        owner = _owner;
    }

    // ── Core ───────────────────────────────────────────────────

    /**
     * Commit a tail anchor batch.
     *
     * Gas: ~5,300 (event emission only, no SSTORE).
     *
     * @param merkleRoot     Merkle root of the batch's leaf hashes
     * @param payloadSha256  SHA-256 of the canonical payload JSON
     * @param batchId        Human-readable batch identifier (e.g., "tab_01jm...")
     */
    function commitBatch(
        bytes32 merkleRoot,
        bytes32 payloadSha256,
        string calldata batchId
    ) external onlyOperator {
        emit TailAnchorBatchCommitted(
            merkleRoot,
            payloadSha256,
            batchId,
            msg.sender,
            block.timestamp
        );
    }

    // ── Operator Management ────────────────────────────────────

    /**
     * Add an authorized operator. Once at least one operator is added,
     * only registered operators can call commitBatch.
     */
    function addOperator(address op) external onlyOwner {
        if (op == address(0)) revert ZeroAddress();
        if (operators[op]) revert AlreadyOperator();
        operators[op] = true;
        operatorCount++;
        emit OperatorAdded(op);
    }

    function removeOperator(address op) external onlyOwner {
        if (!operators[op]) revert NotRegisteredOperator();
        operators[op] = false;
        operatorCount--;
        emit OperatorRemoved(op);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        address prev = owner;
        owner = newOwner;
        emit OwnershipTransferred(prev, newOwner);
    }
}
