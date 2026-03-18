#!/usr/bin/env python3
"""
ARC Data Lake - Write-Once Ingestion System

Immutable storage for ARC-META objects with content-addressed filenames.
"""

import json
import hashlib
import os
from datetime import datetime
from pathlib import Path
from typing import Dict, Any, Optional


class ARCLakeIngestion:
    """Write-once storage manager for ARC-META objects."""

    def __init__(self, lake_root: str = "./arc-lake-data"):
        self.lake_root = Path(lake_root)
        self.raw_dir = self.lake_root / "raw"
        self.index_dir = self.lake_root / "index"

        # Ensure directories exist
        self.raw_dir.mkdir(parents=True, exist_ok=True)
        self.index_dir.mkdir(parents=True, exist_ok=True)

    def compute_content_digest(self, obj: Dict[str, Any]) -> str:
        """
        Compute canonical SHA-256 digest of an ARC-META object.

        Uses sorted JSON with no whitespace for consistent hashing.
        """
        canonical = json.dumps(obj, sort_keys=True, separators=(',', ':'), ensure_ascii=False)
        hash_hex = hashlib.sha256(canonical.encode('utf-8')).hexdigest()
        return f"sha256:{hash_hex}"

    def get_storage_path(self, content_digest: str, timestamp: Optional[datetime] = None) -> Path:
        """
        Generate write-once storage path using date partitioning.

        Format: /raw/YYYY/MM/DD/arc-meta-<hash>.json
        """
        if timestamp is None:
            timestamp = datetime.utcnow()

        # Extract hash from digest
        hash_hex = content_digest.split(':')[1]

        # Create date-partitioned path
        year = timestamp.strftime('%Y')
        month = timestamp.strftime('%m')
        day = timestamp.strftime('%d')

        partition_dir = self.raw_dir / year / month / day
        partition_dir.mkdir(parents=True, exist_ok=True)

        filename = f"arc-meta-{hash_hex}.json"
        return partition_dir / filename

    def ingest(self, obj: Dict[str, Any], force: bool = False) -> Dict[str, Any]:
        """
        Ingest an ARC-META object into the lake.

        Args:
            obj: ARC-META object (must be valid against schema)
            force: If True, overwrite existing file (DANGEROUS - breaks immutability)

        Returns:
            Ingestion result with status and metadata
        """
        # Compute content digest
        content_digest = self.compute_content_digest(obj)

        # Get storage path
        storage_path = self.get_storage_path(content_digest)

        # Check if already exists (deduplication)
        if storage_path.exists() and not force:
            return {
                'status': 'duplicate',
                'content_digest': content_digest,
                'storage_path': str(storage_path),
                'message': 'Object already exists in lake (content-addressed deduplication)'
            }

        # Write object (immutable)
        with open(storage_path, 'w') as f:
            json.dump(obj, f, indent=2, ensure_ascii=False)

        # Make read-only (enforce immutability at filesystem level)
        os.chmod(storage_path, 0o444)  # r--r--r--

        return {
            'status': 'ingested',
            'content_digest': content_digest,
            'storage_path': str(storage_path),
            'ingested_at': datetime.utcnow().isoformat() + 'Z',
            'message': 'Object successfully ingested into immutable storage'
        }

    def retrieve(self, content_digest: str) -> Optional[Dict[str, Any]]:
        """
        Retrieve an object by its content digest.

        Searches across all date partitions (this is why indexing matters!).
        """
        hash_hex = content_digest.split(':')[1]
        filename_pattern = f"arc-meta-{hash_hex}.json"

        # Search through date partitions
        for root, dirs, files in os.walk(self.raw_dir):
            if filename_pattern in files:
                file_path = Path(root) / filename_pattern
                with open(file_path, 'r') as f:
                    return json.load(f)

        return None

    def validate_digest(self, obj: Dict[str, Any], expected_digest: str) -> bool:
        """Verify that an object's content matches expected digest."""
        computed = self.compute_content_digest(obj)
        return computed == expected_digest


def main():
    """CLI interface for ingestion."""
    import sys

    if len(sys.argv) < 2:
        print("Usage: python ingest.py <arc-meta-object.json>")
        sys.exit(1)

    input_file = sys.argv[1]

    # Load object
    with open(input_file, 'r') as f:
        obj = json.load(f)

    # Ingest
    lake = ARCLakeIngestion()
    result = lake.ingest(obj)

    # Report
    print(json.dumps(result, indent=2))

    if result['status'] == 'ingested':
        sys.exit(0)
    elif result['status'] == 'duplicate':
        sys.exit(2)
    else:
        sys.exit(1)


if __name__ == '__main__':
    main()
