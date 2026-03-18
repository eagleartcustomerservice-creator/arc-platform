#!/usr/bin/env python3
"""
ARC Operator Portal - Command Line Interface

Operations console for ARC-META object management.
Provides: Ingest, Verify, Registry View
"""

import json
import sys
import os
from pathlib import Path
from datetime import datetime
from typing import Dict, Any, Optional

# Add parent directories to path
current_dir = Path(__file__).parent
parent_dir = current_dir.parent
arc_lake_dir = parent_dir / 'arc-lake'
sys.path.insert(0, str(arc_lake_dir))
sys.path.insert(0, str(current_dir))

from validator import ARCValidator
from ingest import ARCLakeIngestion
from index_builder import ARCIndexBuilder


class OperatorCLI:
    """Command-line operator interface."""

    def __init__(self):
        self.validator = ARCValidator()
        # Set lake root to arc-lake/arc-lake-data (relative to parent directory)
        current_dir = Path(__file__).parent
        parent_dir = current_dir.parent
        lake_root = parent_dir / 'arc-lake' / 'arc-lake-data'
        self.ingestion = ARCLakeIngestion(lake_root=str(lake_root))
        self.index_builder = ARCIndexBuilder(lake_root=str(lake_root))

    def ingest_asset(self, file_path: str, validate_first: bool = True):
        """
        SCREEN 1: INGEST
        Upload asset + metadata, run validator, show pass/fail
        """
        print("=" * 70)
        print("ARC OPERATOR PORTAL - ASSET INGEST")
        print("=" * 70)
        print(f"File: {file_path}")
        print()

        # Step 1: Validate
        if validate_first:
            print("STEP 1: VALIDATION")
            print("-" * 70)

            is_valid, errors, obj = self.validator.validate_file(file_path)

            if is_valid:
                print("✅ VALIDATION PASSED")
                for msg in errors:
                    print(f"  {msg}")
            else:
                print("❌ VALIDATION FAILED")
                for msg in errors:
                    print(f"  {msg}")
                print()
                print("❌ Ingestion aborted - object must pass validation first.")
                return False

            print()
        else:
            # Load without validation
            with open(file_path, 'r') as f:
                obj = json.load(f)

        # Step 2: Ingest
        print("STEP 2: INGESTION")
        print("-" * 70)

        result = self.ingestion.ingest(obj)

        if result['status'] == 'ingested':
            print(f"✅ INGESTED SUCCESSFULLY")
            print(f"  Content Digest: {result['content_digest']}")
            print(f"  Storage Path: {result['storage_path']}")
            print(f"  Ingested At: {result['ingested_at']}")
        elif result['status'] == 'duplicate':
            print(f"ℹ️  DUPLICATE DETECTED (already in lake)")
            print(f"  Content Digest: {result['content_digest']}")
            print(f"  Storage Path: {result['storage_path']}")
        else:
            print(f"❌ INGESTION FAILED")
            print(f"  Message: {result['message']}")

        print()
        print("STEP 3: INDEX UPDATE (recommended)")
        print("-" * 70)
        print("Run: python3 operator_cli.py rebuild-index")
        print()

        return result['status'] in ['ingested', 'duplicate']

    def verify_asset(self, file_path: str):
        """
        SCREEN 2: VERIFY
        Digest check, signature check, canonical hash display
        """
        print("=" * 70)
        print("ARC OPERATOR PORTAL - ASSET VERIFICATION")
        print("=" * 70)
        print(f"File: {file_path}")
        print()

        # Load object
        try:
            with open(file_path, 'r') as f:
                obj = json.load(f)
        except Exception as e:
            print(f"❌ Error loading file: {e}")
            return False

        # Extract key verification fields
        asset_id = obj.get('asset', {}).get('asset_id', 'N/A')
        asset_digest = obj.get('asset', {}).get('asset_digest', 'N/A')

        print("ASSET IDENTIFICATION")
        print("-" * 70)
        print(f"Asset ID: {asset_id}")
        print(f"Asset Digest: {asset_digest}")
        print()

        # Content digest verification
        print("CONTENT DIGEST VERIFICATION")
        print("-" * 70)

        content_digest = obj.get('integrity', {}).get('content_digest', 'N/A')
        computed_digest = self.ingestion.compute_content_digest(obj)

        print(f"Declared Digest:  {content_digest}")
        print(f"Computed Digest:  {computed_digest}")

        if content_digest == computed_digest:
            print("✅ Content digest matches (object integrity verified)")
        else:
            print("❌ Content digest MISMATCH (object may be tampered or corrupted)")

        print()

        # Signature verification
        print("SIGNATURE VERIFICATION")
        print("-" * 70)

        signing = obj.get('integrity', {}).get('signing', {})
        is_signed = signing.get('signed', False)

        if is_signed:
            print(f"✅ Object is signed")
            print(f"  Algorithm: {signing.get('sig_alg', 'N/A')}")
            print(f"  Key ID: {signing.get('key_id', 'N/A')}")
            print(f"  Signed At: {signing.get('signed_at', 'N/A')}")
            print(f"  Signature: {signing.get('signature', 'N/A')[:50]}...")
            print()
            print("  ⚠️  Note: Cryptographic signature verification not yet implemented")
            print("     (requires key material and signature library)")
        else:
            print("ℹ️  Object is not signed (unsigned draft)")

        print()

        # Schema verification
        print("SCHEMA VERIFICATION")
        print("-" * 70)

        schema_digest = obj.get('payload', {}).get('schema_digest', 'N/A')
        canonical_hash = self.validator.CANONICAL_HASH

        print(f"Payload Schema Digest: {schema_digest}")
        print(f"Canonical v1 Hash:     {canonical_hash}")

        if schema_digest == canonical_hash:
            print("✅ Schema digest matches arc-meta-v1.0.0 canonical hash")
        else:
            print("⚠️  Schema digest does not match canonical v1 hash")
            print("   This object may have been created with a different schema version")

        print()

        # Full validation
        print("FULL SCHEMA VALIDATION")
        print("-" * 70)

        is_valid, errors = self.validator.validate(obj)

        if is_valid:
            print("✅ Object passes arc-meta-v1.0.0 validation")
        else:
            print("❌ Object fails arc-meta-v1.0.0 validation")
            for error in errors:
                print(f"  {error}")

        print()
        return is_valid

    def registry_view(self, asset_id: str = None, content_digest: str = None):
        """
        SCREEN 3: REGISTRY VIEW
        Asset timeline, provenance chain, certification status
        """
        print("=" * 70)
        print("ARC OPERATOR PORTAL - REGISTRY VIEW")
        print("=" * 70)
        print()

        # Load indexes
        assets = self.index_builder.get_index('assets')

        if not assets:
            print("❌ No index found. Run: python3 operator_cli.py rebuild-index")
            return False

        # Find asset
        asset_record = None

        if asset_id:
            asset_record = next((a for a in assets if a.get('asset_id') == asset_id), None)
        elif content_digest:
            asset_record = next((a for a in assets if a.get('content_digest') == content_digest), None)
        else:
            print("❌ Must provide either asset_id or content_digest")
            return False

        if not asset_record:
            print(f"❌ Asset not found in registry")
            return False

        # Load full object
        full_obj = self.ingestion.retrieve(asset_record['content_digest'])

        if not full_obj:
            print(f"❌ Could not retrieve full object from storage")
            return False

        # Display asset summary
        print("ASSET SUMMARY")
        print("-" * 70)
        print(f"Asset ID: {asset_record.get('asset_id', 'N/A')}")
        print(f"Title: {asset_record.get('title', 'N/A')}")
        print(f"Creator: {asset_record.get('creator_display_name', 'N/A')} ({asset_record.get('creator_id', 'N/A')})")
        print(f"Kind: {asset_record.get('asset_kind', 'N/A')}")
        print(f"Medium: {asset_record.get('medium', 'N/A')}")
        print()

        # Provenance chain
        print("PROVENANCE CHAIN")
        print("-" * 70)

        chain = full_obj.get('source', {}).get('chain_of_custody', [])

        if chain:
            for i, event in enumerate(chain, 1):
                print(f"{i}. {event['event_type'].upper()} - {event['event_at']}")
                if 'actor_id' in event:
                    print(f"   Actor: {event['actor_id']}")
                if 'notes' in event:
                    print(f"   Notes: {event['notes']}")
                print()
        else:
            print("  (No chain of custody recorded)")
            print()

        # Rights & licensing
        print("RIGHTS & LICENSING")
        print("-" * 70)
        print(f"License State: {asset_record.get('license_state', 'N/A')}")
        print(f"Copyright Owner: {asset_record.get('copyright_owner_id', 'N/A')}")

        if asset_record.get('expires_at'):
            print(f"Expires: {asset_record['expires_at']}")

        print()

        # Commercial info
        print("COMMERCIAL STATUS")
        print("-" * 70)
        print(f"Edition Type: {asset_record.get('edition_type', 'N/A')}")
        print(f"Edition Size: {asset_record.get('edition_size', 'N/A')}")
        print(f"SKU: {asset_record.get('sku', 'N/A')}")
        print()

        # Certification status
        print("CERTIFICATION STATUS")
        print("-" * 70)

        review_state = asset_record.get('review_state', 'unreviewed')
        signed = asset_record.get('signed', False)

        print(f"Review State: {review_state}")
        print(f"Cryptographically Signed: {'Yes' if signed else 'No'}")

        if signed:
            print(f"  Key ID: {asset_record.get('key_id', 'N/A')}")

        print()

        # Storage info
        print("STORAGE INFORMATION")
        print("-" * 70)
        print(f"Content Digest: {asset_record['content_digest']}")
        print(f"Storage Path: {asset_record['storage_path']}")
        print(f"Indexed At: {asset_record['indexed_at']}")
        print()

        return True

    def rebuild_index(self):
        """Rebuild all indexes from raw storage."""
        print("=" * 70)
        print("ARC OPERATOR PORTAL - REBUILD INDEX")
        print("=" * 70)
        print()

        stats = self.index_builder.scan_and_index()

        print(f"✅ Index rebuild complete!")
        print(f"  Objects scanned: {stats['objects_scanned']}")
        print(f"  Objects indexed: {stats['objects_indexed']}")

        if stats['errors']:
            print(f"  ⚠️  Errors: {len(stats['errors'])}")

        print()
        return True


def main():
    """CLI entry point."""
    cli = OperatorCLI()

    if len(sys.argv) < 2:
        print("ARC OPERATOR PORTAL - Command Line Interface")
        print()
        print("Usage:")
        print("  python3 operator_cli.py ingest <file>")
        print("  python3 operator_cli.py verify <file>")
        print("  python3 operator_cli.py registry <asset_id>")
        print("  python3 operator_cli.py rebuild-index")
        print()
        sys.exit(1)

    command = sys.argv[1]

    if command == 'ingest':
        if len(sys.argv) < 3:
            print("Error: Must provide file path")
            sys.exit(1)
        success = cli.ingest_asset(sys.argv[2])
        sys.exit(0 if success else 1)

    elif command == 'verify':
        if len(sys.argv) < 3:
            print("Error: Must provide file path")
            sys.exit(1)
        success = cli.verify_asset(sys.argv[2])
        sys.exit(0 if success else 1)

    elif command == 'registry':
        if len(sys.argv) < 3:
            print("Error: Must provide asset_id")
            sys.exit(1)
        success = cli.registry_view(asset_id=sys.argv[2])
        sys.exit(0 if success else 1)

    elif command == 'rebuild-index':
        success = cli.rebuild_index()
        sys.exit(0 if success else 1)

    else:
        print(f"Unknown command: {command}")
        sys.exit(1)


if __name__ == '__main__':
    main()
