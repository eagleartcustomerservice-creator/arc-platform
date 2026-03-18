#!/usr/bin/env python3
"""
ARC Data Lake - Index Builder

Extracts key fields from ARC-META objects and builds denormalized indexes
for efficient querying without scanning the entire lake.
"""

import json
import os
from pathlib import Path
from typing import Dict, List, Any, Optional
from collections import defaultdict
from datetime import datetime


class ARCIndexBuilder:
    """Builds and maintains denormalized indexes over ARC-META objects."""

    def __init__(self, lake_root: str = "./arc-lake-data"):
        self.lake_root = Path(lake_root)
        self.raw_dir = self.lake_root / "raw"
        self.index_dir = self.lake_root / "index"

        self.index_dir.mkdir(parents=True, exist_ok=True)

    def extract_index_fields(self, obj: Dict[str, Any], content_digest: str, storage_path: str) -> Dict[str, Any]:
        """
        Extract indexable fields from an ARC-META object.

        Returns a lightweight record for indexing.
        """
        record = {
            'content_digest': content_digest,
            'storage_path': storage_path,
            'indexed_at': datetime.utcnow().isoformat() + 'Z'
        }

        # Asset fields
        if 'asset' in obj:
            record['asset_id'] = obj['asset'].get('asset_id')
            record['asset_digest'] = obj['asset'].get('asset_digest')
            record['asset_kind'] = obj['asset'].get('asset_kind')

        # Source fields
        if 'source' in obj:
            record['source_type'] = obj['source'].get('source_type')
            record['captured_at'] = obj['source'].get('captured_at')

            # Operator
            if 'operator' in obj['source']:
                record['operator_id'] = obj['source']['operator'].get('operator_id')
                record['org_id'] = obj['source']['operator'].get('org_id')

        # Payload fields
        if 'payload' in obj:
            # Facts
            if 'facts' in obj['payload']:
                record['title'] = obj['payload']['facts'].get('title')
                record['medium'] = obj['payload']['facts'].get('medium')
                record['keywords'] = obj['payload']['facts'].get('keywords', [])

                # Creator
                if 'creator' in obj['payload']['facts']:
                    record['creator_id'] = obj['payload']['facts']['creator'].get('creator_id')
                    record['creator_display_name'] = obj['payload']['facts']['creator'].get('display_name')

            # Rights
            if 'rights' in obj['payload']:
                record['license_state'] = obj['payload']['rights'].get('license_state')
                record['expires_at'] = obj['payload']['rights'].get('expires_at')

                # Copyright owner
                if 'copyright_owner' in obj['payload']['rights']:
                    record['copyright_owner_id'] = obj['payload']['rights']['copyright_owner'].get('owner_id')

            # Commercial
            if 'commercial' in obj['payload']:
                record['edition_type'] = obj['payload']['commercial'].get('edition_type')
                record['edition_size'] = obj['payload']['commercial'].get('edition_size')
                record['sku'] = obj['payload']['commercial'].get('sku')

        # Integrity fields
        if 'integrity' in obj:
            if 'signing' in obj['integrity']:
                record['signed'] = obj['integrity']['signing'].get('signed')
                record['key_id'] = obj['integrity']['signing'].get('key_id')

        # Audit fields
        if 'audit' in obj:
            if 'review' in obj['audit']:
                record['review_state'] = obj['audit']['review'].get('review_state')

        return record

    def scan_and_index(self) -> Dict[str, Any]:
        """
        Scan the entire raw lake and rebuild indexes.

        This is the "nightly job" mentioned in the architecture.
        For large lakes, this would be incremental, but for MVP it's full scan.
        """
        # Initialize index structures
        assets_index = []
        creators_index = defaultdict(list)
        licenses_index = defaultdict(list)
        keywords_index = defaultdict(list)

        # Statistics
        stats = {
            'objects_scanned': 0,
            'objects_indexed': 0,
            'errors': []
        }

        # Scan raw directory
        for root, dirs, files in os.walk(self.raw_dir):
            for filename in files:
                if not filename.endswith('.json'):
                    continue

                file_path = Path(root) / filename
                stats['objects_scanned'] += 1

                try:
                    # Load object
                    with open(file_path, 'r') as f:
                        obj = json.load(f)

                    # Extract hash from filename
                    hash_hex = filename.replace('arc-meta-', '').replace('.json', '')
                    content_digest = f"sha256:{hash_hex}"

                    # Extract index fields
                    record = self.extract_index_fields(obj, content_digest, str(file_path))

                    # Add to main assets index
                    assets_index.append(record)

                    # Add to creator index
                    if 'creator_id' in record and record['creator_id']:
                        creators_index[record['creator_id']].append({
                            'asset_id': record.get('asset_id'),
                            'content_digest': content_digest,
                            'title': record.get('title'),
                            'storage_path': record['storage_path']
                        })

                    # Add to license index
                    if 'license_state' in record and record['license_state']:
                        licenses_index[record['license_state']].append({
                            'asset_id': record.get('asset_id'),
                            'content_digest': content_digest,
                            'creator_id': record.get('creator_id'),
                            'storage_path': record['storage_path']
                        })

                    # Add to keywords index
                    for keyword in record.get('keywords', []):
                        keywords_index[keyword].append({
                            'asset_id': record.get('asset_id'),
                            'content_digest': content_digest,
                            'title': record.get('title')
                        })

                    stats['objects_indexed'] += 1

                except Exception as e:
                    stats['errors'].append({
                        'file': str(file_path),
                        'error': str(e)
                    })

        # Write indexes to disk
        self._write_index('assets.json', assets_index)
        self._write_index('creators.json', dict(creators_index))
        self._write_index('licenses.json', dict(licenses_index))
        self._write_index('keywords.json', dict(keywords_index))

        # Write stats
        stats['indexed_at'] = datetime.utcnow().isoformat() + 'Z'
        stats['index_files'] = ['assets.json', 'creators.json', 'licenses.json', 'keywords.json']

        self._write_index('_stats.json', stats)

        return stats

    def _write_index(self, filename: str, data: Any):
        """Write index file with pretty formatting."""
        index_path = self.index_dir / filename
        with open(index_path, 'w') as f:
            json.dump(data, f, indent=2, ensure_ascii=False)

    def get_index(self, index_name: str) -> Optional[Any]:
        """Load an index by name."""
        index_path = self.index_dir / f"{index_name}.json"
        if not index_path.exists():
            return None

        with open(index_path, 'r') as f:
            return json.load(f)


def main():
    """CLI interface for index builder."""
    print("🔨 Building ARC Data Lake indexes...")

    builder = ARCIndexBuilder()
    stats = builder.scan_and_index()

    print(f"\n✅ Indexing complete!")
    print(f"   Objects scanned: {stats['objects_scanned']}")
    print(f"   Objects indexed: {stats['objects_indexed']}")

    if stats['errors']:
        print(f"\n⚠️  Errors encountered: {len(stats['errors'])}")
        for error in stats['errors'][:5]:  # Show first 5
            print(f"   - {error['file']}: {error['error']}")

    print(f"\n📊 Index files created:")
    for index_file in stats['index_files']:
        index_path = Path("./arc-lake-data/index") / index_file
        size = index_path.stat().st_size if index_path.exists() else 0
        print(f"   - {index_file} ({size:,} bytes)")


if __name__ == '__main__':
    main()
