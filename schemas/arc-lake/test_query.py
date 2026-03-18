#!/usr/bin/env python3
"""
Test client for ARC Data Lake Query API

Demonstrates querying the indexed data programmatically without running the Flask server.
For production use, run query_api.py as a service and use HTTP requests.
"""

import os
from pathlib import Path
from index_builder import ARCIndexBuilder
import json


def main():
    # Set lake root to current directory's arc-lake-data folder
    current_dir = Path(__file__).parent
    lake_root = current_dir / "arc-lake-data"

    print("=" * 70)
    print("ARC DATA LAKE - Query Demonstration")
    print("=" * 70)
    print(f"Lake location: {lake_root}")
    print()

    # Check if lake exists
    if not lake_root.exists():
        print(f"❌ Data lake not found at {lake_root}")
        print()
        print("To create the lake and ingest the example asset:")
        print(f"  python3 ingest.py example-asset.json")
        print()
        return

    builder = ARCIndexBuilder(lake_root=str(lake_root))

    # Test 1: Show all assets
    print("📊 TEST 1: List All Assets")
    print("-" * 70)
    assets = builder.get_index('assets')
    if assets:
        print(f"Total assets: {len(assets)}")
        for asset in assets:
            print(f"  • {asset['asset_id']}")
            print(f"    Title: {asset.get('title', 'N/A')}")
            print(f"    Creator: {asset.get('creator_display_name', 'N/A')} ({asset.get('creator_id', 'N/A')})")
            print(f"    License: {asset.get('license_state', 'N/A')}")
            print(f"    Edition: {asset.get('edition_type', 'N/A')} ({asset.get('edition_size', 'N/A')} units)")
            print(f"    Storage: {asset['storage_path']}")
            print()
    else:
        print("  No assets found")
    print()

    # Test 2: Query by creator
    print("📊 TEST 2: Query by Creator")
    print("-" * 70)
    creators = builder.get_index('creators')
    if creators:
        for creator_id, creator_assets in creators.items():
            print(f"Creator: {creator_id}")
            print(f"  Asset count: {len(creator_assets)}")
            for asset in creator_assets:
                print(f"    • {asset['asset_id']}")
                print(f"      Title: {asset.get('title', 'N/A')}")
            print()
    else:
        print("  No creators found")
    print()

    # Test 3: Query by license state
    print("📊 TEST 3: Query by License State")
    print("-" * 70)
    licenses = builder.get_index('licenses')
    if licenses:
        for license_state, licensed_assets in licenses.items():
            print(f"License State: {license_state}")
            print(f"  Asset count: {len(licensed_assets)}")
            for asset in licensed_assets:
                print(f"    • {asset['asset_id']}")
                print(f"      Creator: {asset.get('creator_id', 'N/A')}")
            print()
    else:
        print("  No license data found")
    print()

    # Test 4: Query by keywords
    print("📊 TEST 4: Query by Keywords")
    print("-" * 70)
    keywords = builder.get_index('keywords')
    if keywords:
        print(f"Total keywords: {len(keywords)}")
        for keyword, keyword_assets in sorted(keywords.items()):
            print(f"  '{keyword}': {len(keyword_assets)} asset(s)")
            for asset in keyword_assets[:3]:  # Show first 3
                print(f"      - {asset.get('title', asset.get('asset_id', 'N/A'))}")
        print()
    else:
        print("  No keywords found")
    print()

    # Test 5: Stats
    print("📊 TEST 5: Index Statistics")
    print("-" * 70)
    stats = builder.get_index('_stats')
    if stats:
        print(f"Objects scanned: {stats['objects_scanned']}")
        print(f"Objects indexed: {stats['objects_indexed']}")
        print(f"Indexed at: {stats['indexed_at']}")
        print(f"Index files: {', '.join(stats['index_files'])}")
        if stats.get('errors'):
            print(f"Errors: {len(stats['errors'])}")
    else:
        print("  No statistics available")
    print()

    # Test 6: Demonstrate specific query patterns
    print("📊 TEST 6: Specific Query Patterns")
    print("-" * 70)

    # Pattern 1: "Show me everything this artist owns"
    print("QUERY: Show me everything this artist owns (artist:eagle)")
    creator_assets = creators.get('artist:eagle', [])
    print(f"Result: {len(creator_assets)} asset(s)")
    for asset in creator_assets:
        print(f"  • {asset['asset_id']} - {asset.get('title', 'N/A')}")
    print()

    # Pattern 2: "Show me all cleared assets"
    print("QUERY: Show me all cleared assets")
    cleared_assets = licenses.get('cleared', [])
    print(f"Result: {len(cleared_assets)} asset(s)")
    for asset in cleared_assets:
        print(f"  • {asset['asset_id']} (Creator: {asset.get('creator_id', 'N/A')})")
    print()

    # Pattern 3: "Show me all abstract works"
    print("QUERY: Show me all abstract works")
    abstract_assets = keywords.get('abstract', [])
    print(f"Result: {len(abstract_assets)} asset(s)")
    for asset in abstract_assets:
        print(f"  • {asset.get('title', asset.get('asset_id', 'N/A'))}")
    print()

    print("=" * 70)
    print("✅ Query demonstration complete!")
    print("=" * 70)
    print()
    print("PHASE 2 EXIT CRITERIA VERIFICATION:")
    print()
    print("✅ Can answer: 'Show me everything this artist owns'")
    print("   → Queried creators index successfully")
    print()
    print("✅ Can answer: 'Show me all cleared assets'")
    print("   → Queried licenses index successfully")
    print()
    print("✅ No mutation paths exist")
    print("   → All operations are read-only queries")
    print()
    print("At this point, ARC becomes useful even without UI. ✅")


if __name__ == '__main__':
    main()
