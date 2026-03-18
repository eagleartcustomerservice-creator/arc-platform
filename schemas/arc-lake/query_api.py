#!/usr/bin/env python3
"""
ARC Data Lake - Query API

Read-only REST API for querying indexed ARC-META objects.
No mutation paths exist - this is purely for retrieval.
"""

from flask import Flask, jsonify, request, abort
from pathlib import Path
import json
from typing import Dict, List, Any, Optional


app = Flask(__name__)

# Configuration
LAKE_ROOT = Path("./arc-lake-data")
INDEX_DIR = LAKE_ROOT / "index"
RAW_DIR = LAKE_ROOT / "raw"


# ============================================================================
# Index Loaders
# ============================================================================

def load_index(index_name: str) -> Optional[Any]:
    """Load an index file by name."""
    index_path = INDEX_DIR / f"{index_name}.json"
    if not index_path.exists():
        return None

    with open(index_path, 'r') as f:
        return json.load(f)


def load_object_by_digest(content_digest: str) -> Optional[Dict[str, Any]]:
    """Load full ARC-META object from storage."""
    hash_hex = content_digest.split(':')[1]
    filename_pattern = f"arc-meta-{hash_hex}.json"

    # Search through date partitions
    for root, dirs, files in RAW_DIR.rglob(filename_pattern):
        with open(root, 'r') as f:
            return json.load(f)

    return None


# ============================================================================
# API Endpoints
# ============================================================================

@app.route('/health', methods=['GET'])
def health():
    """Health check endpoint."""
    stats = load_index('_stats')
    return jsonify({
        'status': 'healthy',
        'service': 'ARC Data Lake Query API',
        'version': '1.0.0',
        'read_only': True,
        'last_index_update': stats.get('indexed_at') if stats else None
    })


@app.route('/stats', methods=['GET'])
def stats():
    """Return indexing statistics."""
    stats_data = load_index('_stats')
    if not stats_data:
        return jsonify({'error': 'No index statistics available'}), 404

    return jsonify(stats_data)


@app.route('/assets', methods=['GET'])
def list_assets():
    """
    List all assets with optional filtering.

    Query params:
        - creator_id: Filter by creator
        - license_state: Filter by license state
        - edition_type: Filter by edition type
        - keyword: Filter by keyword
        - limit: Max results (default 100)
        - offset: Pagination offset (default 0)
    """
    assets = load_index('assets')
    if assets is None:
        return jsonify({'error': 'Assets index not found'}), 404

    # Apply filters
    filtered = assets

    creator_id = request.args.get('creator_id')
    if creator_id:
        filtered = [a for a in filtered if a.get('creator_id') == creator_id]

    license_state = request.args.get('license_state')
    if license_state:
        filtered = [a for a in filtered if a.get('license_state') == license_state]

    edition_type = request.args.get('edition_type')
    if edition_type:
        filtered = [a for a in filtered if a.get('edition_type') == edition_type]

    keyword = request.args.get('keyword')
    if keyword:
        filtered = [a for a in filtered if keyword in a.get('keywords', [])]

    # Pagination
    limit = int(request.args.get('limit', 100))
    offset = int(request.args.get('offset', 0))

    paginated = filtered[offset:offset + limit]

    return jsonify({
        'total': len(filtered),
        'limit': limit,
        'offset': offset,
        'results': paginated
    })


@app.route('/assets/<path:asset_id>', methods=['GET'])
def get_asset(asset_id: str):
    """
    Get a specific asset by ID.

    Returns index record by default.
    Use ?full=true to return complete ARC-META object.
    """
    assets = load_index('assets')
    if assets is None:
        return jsonify({'error': 'Assets index not found'}), 404

    # Find asset
    asset_record = next((a for a in assets if a.get('asset_id') == asset_id), None)

    if not asset_record:
        return jsonify({'error': f'Asset not found: {asset_id}'}), 404

    # Return full object if requested
    if request.args.get('full') == 'true':
        full_obj = load_object_by_digest(asset_record['content_digest'])
        if full_obj:
            return jsonify(full_obj)

    return jsonify(asset_record)


@app.route('/creators', methods=['GET'])
def list_creators():
    """List all creators with their asset counts."""
    creators = load_index('creators')
    if creators is None:
        return jsonify({'error': 'Creators index not found'}), 404

    summary = [
        {
            'creator_id': creator_id,
            'asset_count': len(assets)
        }
        for creator_id, assets in creators.items()
    ]

    return jsonify({
        'total_creators': len(summary),
        'creators': summary
    })


@app.route('/creators/<path:creator_id>', methods=['GET'])
def get_creator_assets(creator_id: str):
    """Get all assets for a specific creator."""
    creators = load_index('creators')
    if creators is None:
        return jsonify({'error': 'Creators index not found'}), 404

    assets = creators.get(creator_id)
    if assets is None:
        return jsonify({'error': f'Creator not found: {creator_id}'}), 404

    return jsonify({
        'creator_id': creator_id,
        'asset_count': len(assets),
        'assets': assets
    })


@app.route('/licenses', methods=['GET'])
def list_license_states():
    """List all license states with asset counts."""
    licenses = load_index('licenses')
    if licenses is None:
        return jsonify({'error': 'Licenses index not found'}), 404

    summary = [
        {
            'license_state': state,
            'asset_count': len(assets)
        }
        for state, assets in licenses.items()
    ]

    return jsonify({
        'total_states': len(summary),
        'license_states': summary
    })


@app.route('/licenses/<license_state>', methods=['GET'])
def get_assets_by_license(license_state: str):
    """Get all assets with a specific license state."""
    licenses = load_index('licenses')
    if licenses is None:
        return jsonify({'error': 'Licenses index not found'}), 404

    assets = licenses.get(license_state)
    if assets is None:
        return jsonify({'error': f'License state not found: {license_state}'}), 404

    return jsonify({
        'license_state': license_state,
        'asset_count': len(assets),
        'assets': assets
    })


@app.route('/keywords', methods=['GET'])
def list_keywords():
    """List all keywords with asset counts."""
    keywords_idx = load_index('keywords')
    if keywords_idx is None:
        return jsonify({'error': 'Keywords index not found'}), 404

    summary = [
        {
            'keyword': keyword,
            'asset_count': len(assets)
        }
        for keyword, assets in keywords_idx.items()
    ]

    # Sort by count (descending)
    summary.sort(key=lambda x: x['asset_count'], reverse=True)

    return jsonify({
        'total_keywords': len(summary),
        'keywords': summary
    })


@app.route('/keywords/<keyword>', methods=['GET'])
def get_assets_by_keyword(keyword: str):
    """Get all assets tagged with a specific keyword."""
    keywords_idx = load_index('keywords')
    if keywords_idx is None:
        return jsonify({'error': 'Keywords index not found'}), 404

    assets = keywords_idx.get(keyword)
    if assets is None:
        return jsonify({'error': f'Keyword not found: {keyword}'}), 404

    return jsonify({
        'keyword': keyword,
        'asset_count': len(assets),
        'assets': assets
    })


@app.route('/query/cleared', methods=['GET'])
def query_cleared():
    """Convenience endpoint: Get all cleared (licensed) assets."""
    licenses = load_index('licenses')
    if licenses is None:
        return jsonify({'error': 'Licenses index not found'}), 404

    cleared = licenses.get('cleared', [])

    return jsonify({
        'license_state': 'cleared',
        'asset_count': len(cleared),
        'assets': cleared
    })


# ============================================================================
# Error Handlers
# ============================================================================

@app.errorhandler(404)
def not_found(error):
    return jsonify({'error': 'Not found'}), 404


@app.errorhandler(500)
def internal_error(error):
    return jsonify({'error': 'Internal server error'}), 500


# ============================================================================
# Main
# ============================================================================

def main():
    """Run the development server."""
    print("🚀 Starting ARC Data Lake Query API...")
    print(f"📂 Lake root: {LAKE_ROOT}")
    print(f"📊 Index directory: {INDEX_DIR}")
    print(f"🔒 Read-only mode: No mutation endpoints available")
    print()
    print("Available endpoints:")
    print("  GET  /health              - Health check")
    print("  GET  /stats               - Index statistics")
    print("  GET  /assets              - List all assets (with filters)")
    print("  GET  /assets/{id}         - Get specific asset")
    print("  GET  /creators            - List all creators")
    print("  GET  /creators/{id}       - Get creator's assets")
    print("  GET  /licenses            - List license states")
    print("  GET  /licenses/{state}    - Get assets by license state")
    print("  GET  /keywords            - List all keywords")
    print("  GET  /keywords/{keyword}  - Get assets by keyword")
    print("  GET  /query/cleared       - Get all cleared assets")
    print()

    app.run(host='0.0.0.0', port=5000, debug=True)


if __name__ == '__main__':
    main()
