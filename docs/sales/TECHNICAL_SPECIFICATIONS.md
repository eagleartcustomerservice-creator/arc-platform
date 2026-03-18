# Technical Specifications

**EFA | ARC Studios Museum Licensing Platform**
**Document Version**: 1.0
**Last Updated**: January 2024

---

## Table of Contents

1. [File Formats & Specifications](#file-formats--specifications)
2. [Display Compatibility](#display-compatibility)
3. [Color Management](#color-management)
4. [Blockchain Infrastructure](#blockchain-infrastructure)
5. [API Documentation](#api-documentation)
6. [Security & Compliance](#security--compliance)
7. [Network Requirements](#network-requirements)
8. [Support & Maintenance](#support--maintenance)

---

## File Formats & Specifications

### Master Archive Files

**Format**: TIFF (Tagged Image File Format)
**Bit Depth**: 16-bit per channel (48-bit total)
**Color Space**: ProPhoto RGB (ROMM RGB)
**Compression**: Lossless LZW or uncompressed
**Resolution**: Up to 12,000 × 9,000 pixels (108 megapixels)
**File Size**: 200 MB - 1.5 GB per file
**Metadata**: Embedded EXIF, IPTC, XMP
**ICC Profile**: Custom EFA calibration or museum-specified standard

**Use Case**: Long-term archival, conservation, research

---

### Display-Ready Files

#### 4K Digital Displays
**Format**: JPEG 2000 (lossless) or PNG
**Resolution**: 3840 × 2160 pixels (8.3 megapixels)
**Color Space**: sRGB IEC61966-2.1
**Bit Depth**: 8-bit per channel (24-bit total)
**File Size**: 15-40 MB
**Optimization**: Embedded display profile, optimized for 60Hz refresh

#### 8K Digital Displays
**Format**: JPEG 2000 (lossless) or PNG
**Resolution**: 7680 × 4320 pixels (33.2 megapixels)
**Color Space**: sRGB or DCI-P3 (specify at delivery)
**Bit Depth**: 10-bit per channel (30-bit total) where supported
**File Size**: 60-150 MB
**Optimization**: Embedded display profile, optimized for 60Hz refresh

#### 12K+ Ultra-High Resolution
**Format**: TIFF or JPEG 2000
**Resolution**: 12,000+ pixels (longest dimension)
**Color Space**: Adobe RGB (1998) or DCI-P3
**Bit Depth**: 16-bit per channel for TIFF, 12-bit for JPEG 2000
**File Size**: 200-800 MB
**Use Case**: Large-format LED walls, immersive installations

---

### Projection Files

#### Standard Cinema Projection
**Format**: DCP (Digital Cinema Package) or ProRes 4444
**Resolution**: 2K (2048 × 1080) or 4K (4096 × 2160)
**Color Space**: DCI-P3 (SMPTE 428-1)
**Frame Rate**: 24 fps (cinematic) or 60 fps (smooth motion)
**Bit Depth**: 12-bit XYZ color space (DCP) or 12-bit RGB (ProRes)
**Audio**: 48 kHz, 24-bit WAV (if applicable)

#### High Dynamic Range (HDR)
**Format**: TIFF sequence or ProRes 4444 XQ
**Resolution**: 4K or 8K
**Color Space**: Rec. 2020 with PQ or HLG transfer function
**Bit Depth**: 10-bit minimum, 12-bit preferred
**Peak Brightness**: Mastered for 1000 nits (HDR10) or 4000 nits (Dolby Vision)
**Metadata**: HDR10+ or Dolby Vision metadata embedded

---

### Web & Interactive Files

#### Web Gallery/Virtual Tours
**Format**: JPEG (progressive) or WebP
**Resolution**: 1920 × 1080 (Full HD) to 3840 × 2160 (4K)
**Color Space**: sRGB
**File Size**: Optimized for fast loading (< 2 MB per image)
**Metadata**: Stripped for privacy, artist credit in IPTC

#### Zoom/Deep Zoom
**Format**: Tiled JPEG or Zoomify format
**Resolution**: Full resolution master (12K+)
**Tiles**: 256 × 256 pixel tiles, multiple zoom levels
**Delivery**: Via CDN for fast global access

---

### ARC Universe Video Content

#### Cinematic Lore Films
**Format**: H.265/HEVC (4:4:4 chroma sampling)
**Container**: MP4 or MKV
**Resolution**: 3840 × 2160 (4K UHD)
**Frame Rate**: 24 fps (cinematic) or 30 fps (broadcast)
**Bit Rate**: 50-100 Mbps (variable bit rate)
**Audio**: 5.1 surround, 48 kHz, 24-bit, AAC or FLAC
**Subtitles**: WebVTT, multiple languages available
**Duration**: 5-15 minutes per episode

#### Sound Traveler Audio-Visual Installations
**Format**: H.265/HEVC or ProRes 422 HQ
**Resolution**: 3840 × 2160 or 7680 × 4320
**Frame Rate**: 60 fps (smooth, meditative motion)
**Bit Rate**: 100-200 Mbps
**Audio**: Binaural stereo or 5.1/7.1 surround, 48 kHz, 24-bit
**Duration**: 10-60 minutes (loopable)

---

## Display Compatibility

### Tested & Certified Systems

#### Commercial Displays
✅ **Samsung** (The Wall, IER/QMR series)
- Resolution: Up to 8K (7680 × 4320)
- HDR: HDR10+
- Calibration: Built-in ISF modes supported

✅ **LG** (UH5 series, webOS displays)
- Resolution: Up to 8K
- HDR: HDR10, HLG
- Calibration: Compatible with CalMAN

✅ **Sony** (Professional BRAVIA series)
- Resolution: Up to 4K
- HDR: HDR10, Dolby Vision, HLG
- Calibration: X1 processor supports custom profiles

#### Projection Systems
✅ **Christie** (D4K/D2K series, Griffyn series)
- Resolution: 2K, 4K
- Brightness: 10,000 - 30,000 lumens
- Color: Full DCI-P3 gamut

✅ **Barco** (UDX, HDX series)
- Resolution: 4K (4096 × 2160)
- HDR: HLG, PQ (up to 6000 nits peak)
- Calibration: Built-in color correction

✅ **Epson** (Pro L-series laser projectors)
- Resolution: 4K enhancement (pixel shift)
- Brightness: 10,000 - 25,000 lumens
- Color: Wide color gamut

#### Media Players
✅ **BrightSign** (XT1144, XD1034, HD1024)
- Resolution: Up to 4K
- Playback: H.265, H.264, JPEG 2000
- Control: GPIO, serial, network

✅ **Crestron** (DM-MD series)
- Resolution: Up to 4K @ 60Hz
- Formats: All standard video formats
- Integration: Full control system integration

✅ **Savant** (SmartMedia players)
- Resolution: Up to 4K
- Control: iOS/Android app, voice control
- Automation: Lighting, audio sync

---

### Recommended Specifications

For optimal color accuracy and visitor experience:

**Display Type**: IPS, OLED, or quantum dot LCD
**Resolution**: 4K minimum (8K for large installations)
**Brightness**: 300-500 nits for indoor galleries
**Contrast Ratio**: 1000:1 minimum (3000:1+ preferred)
**Color Gamut**: 99%+ sRGB, 90%+ Adobe RGB
**Viewing Angle**: 178° horizontal and vertical
**Refresh Rate**: 60 Hz minimum
**Calibration**: Hardware LUT for accurate color

**For Projection**:
**Throw Ratio**: Calculate based on gallery dimensions
**Ambient Light Rejection**: Consider ALR screens for bright spaces
**Lens Shift**: Recommended for flexible installation
**Color Wheel**: 6-segment minimum (projectors)

---

## Color Management

### EFA Optical Precision Capture Standards

**Illumination**: D50 (5000K, CIE Standard Illuminant)
**Lighting Uniformity**: ±5% across capture area
**Cross-Polarization**: Eliminates glare and surface reflections
**Spectral Measurement**: X-Rite i1Pro spectrophotometer
**Calibration Frequency**: Monthly verification against NIST-traceable standards
**Color Accuracy**: ΔE < 1.0 for critical colors (museum conservation requirement)

### Color Spaces Explained

**ProPhoto RGB** (Archive Master):
- Gamut: Encompasses 90% of all visible colors
- Use: Long-term archival, maximum color information
- Not for direct display (too wide for most screens)

**Adobe RGB (1998)** (Working Space):
- Gamut: 50% larger than sRGB, covers most print gamuts
- Use: Editing, high-end displays, professional printing
- 35% of pro displays support this

**sRGB IEC61966-2.1** (Standard Display):
- Gamut: Standard for web, consumer displays, projectors
- Use: Most digital signage, web galleries, consumer TVs
- 99%+ of displays support this

**DCI-P3** (Cinema/Wide Gamut Display):
- Gamut: 25% larger than sRGB, cinema standard
- Use: HDR displays, Apple displays, high-end projectors
- 70% of modern premium displays support this

### ICC Profiles

Every delivered file includes embedded ICC profile:
- Specifies exact color space
- Enables accurate color translation across devices
- Maintained through entire delivery pipeline

**Custom Profiles Available**:
- Museum-specific calibration
- Match existing collection standards
- Compensation for ambient lighting
- Gallery-specific viewing conditions

### Calibration Support

**Included with All Licenses**:
- Calibration target images (digital Gray Card, ColorChecker)
- Step-by-step calibration guide (PDF + video)
- Remote calibration support (video call with technician)
- Verification using smartphone camera + app

**Optional Add-Ons**:
- On-site calibration with professional equipment: $500/day
- Annual recalibration service: $200/display/year
- Hardware calibration device (X-Rite i1Display Pro): $250 (purchase)

### Viewing Conditions

**Recommended Gallery Lighting**:
- Illumination: 150-300 lux (standard museum lighting)
- Color Temperature: 3000K-4000K (warm white)
- CRI: >90 (high color rendering)
- Avoid: Direct sunlight, colored accent lighting near displays

---

## Blockchain Infrastructure

### Supported Networks

#### Polygon (Default)
**Advantages**:
- Low transaction fees ($0.01-$0.10)
- Fast confirmation (2-5 seconds)
- Ethereum-compatible (easy bridging)
- Environmentally friendly (Proof of Stake)

**Use Cases**: Most museum licenses, frequent updates

**Explorer**: polygonscan.com

#### Ethereum Layer 2 (Arbitrum, Optimism)
**Advantages**:
- Moderate fees ($0.50-$2.00)
- Ethereum security
- Growing ecosystem

**Use Cases**: Premium licenses, collector-grade works

**Explorers**: arbiscan.io, optimistic.etherscan.io

#### Ethereum Mainnet
**Advantages**:
- Maximum security
- Widest market recognition
- Highest liquidity

**Disadvantages**:
- Higher fees ($5-$50 depending on congestion)
- Slower confirmation (2-5 minutes)

**Use Cases**: Ultra-premium works, flagship collections

**Explorer**: etherscan.io

---

### Smart Contract Architecture

#### ArcMasterworks.sol (ERC-721)
**Purpose**: Core NFT contract for provenance tracking
**Standard**: ERC-721 (Non-Fungible Token)
**Features**:
- Unique token per artwork certification
- On-chain provenance hash (SHA-256)
- Metadata URI (points to IPFS or server)
- Transferable ownership
- Freeze metadata after certification

**On-Chain Data** (per token):
```solidity
struct Provenance {
    bytes32 masterworkHash;     // SHA-256 of master file
    bytes32 proofPolicyHash;    // Certification policy version
    bool metadataFrozen;        // Prevents URI changes
    uint256 editionId;          // Edition definition ID
    uint32 editionNo;           // Edition number (1-N)
}
```

**Gas Costs** (Polygon):
- Mint: ~$0.02
- Transfer: ~$0.01
- Metadata update (before freeze): ~$0.01

---

#### ArcRoyalty.sol (ERC-2981)
**Purpose**: Automated royalty distribution
**Standard**: ERC-2981 (NFT Royalty Standard)
**Features**:
- 10% default royalty on secondary sales
- Automatic split: 60% artist, 40% platform
- Marketplace-agnostic (works with OpenSea, Rarible, etc.)

**Example**:
Secondary sale at $10,000 → $1,000 royalty → $600 artist, $400 platform

---

#### LicenseManager.sol (Custom)
**Purpose**: Manage museum licensing rights
**Features**:
- On-chain license agreement records
- Usage limit tracking
- Expiration enforcement
- Territory restrictions
- Automatic renewal

**On-Chain Data** (per license):
```solidity
struct License {
    address licensee;           // Museum's Ethereum address
    uint256 tokenId;            // Which artwork
    uint256 expirationDate;     // Unix timestamp
    uint16 usageLimit;          // Max displays (0 = unlimited)
    uint16 usageCount;          // Current count
    bytes32 territoryHash;      // Territory restrictions
    bool isExclusive;           // Exclusive license flag
}
```

---

### SHA-256 Hash Anchoring

**Process**:
1. EFA captures masterwork → Master TIFF file
2. Generate canonical JSON payload:
```json
{
  "artist_name": "Sarah Chen",
  "work_title": "Ethereal Dawn",
  "creation_date": "2023-08-15",
  "medium": "Oil on canvas",
  "dimensions": "48 x 36 inches",
  "capture_date": "2024-01-10T14:30:00Z",
  "efa_operator": "John Doe",
  "camera_model": "Phase One IQ4 150MP",
  "capture_settings": {...},
  "file_sha256": "a7f8d9e..."
}
```
3. SHA-256 hash of canonical payload: `4f3b2c1...` (32 bytes)
4. Record hash on blockchain (immutable)
5. Anyone can verify: hash(payload) == on-chain hash

**Verification Tools**:
- Web portal: Paste JSON, verify hash
- Command-line: `sha256sum payload.json`
- API: `POST /api/verify` with JSON payload

---

### IPFS Metadata Storage

**Decentralized Storage**:
- Metadata stored on IPFS (InterPlanetary File System)
- Content-addressed (CID = hash of content)
- Pinned by multiple providers (Pinata, Infura, Filebase)
- Redundancy: 3+ geographic locations

**Metadata Structure** (JSON):
```json
{
  "name": "Ethereal Dawn",
  "description": "Oil on canvas, 48 x 36 inches. Captured by EFA Optical Precision Lab.",
  "image": "ipfs://QmX...",
  "attributes": [
    {"trait_type": "Artist", "value": "Sarah Chen"},
    {"trait_type": "Medium", "value": "Oil on canvas"},
    {"trait_type": "Capture Date", "value": "2024-01-10"},
    {"trait_type": "EFA Certified", "value": "Yes"}
  ],
  "external_url": "https://platform.com/works/mast_...",
  "certification_document": "ipfs://QmY..."
}
```

---

## API Documentation

### REST API Overview

**Base URL**: `https://api.efa-arc.com/v1`
**Authentication**: OAuth 2.0 or API Key
**Rate Limits**: 1,000 requests/hour (higher tiers available)
**Response Format**: JSON
**Documentation**: OpenAPI 3.0 spec available

---

### Authentication

#### OAuth 2.0 (Recommended)
```http
POST /oauth/token
Content-Type: application/x-www-form-urlencoded

grant_type=client_credentials
&client_id=YOUR_CLIENT_ID
&client_secret=YOUR_CLIENT_SECRET
```

Response:
```json
{
  "access_token": "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...",
  "token_type": "Bearer",
  "expires_in": 3600
}
```

#### API Key (Simpler)
```http
GET /api/works
Authorization: Bearer YOUR_API_KEY
```

---

### Key Endpoints

#### Browse Available Works
```http
GET /api/enterprise/license-types
```

Response:
```json
{
  "success": true,
  "data": [
    {
      "type_id": "lt_digital_display",
      "type_code": "digital_display",
      "type_name": "Digital Display License",
      "base_price_cents": 150000,
      "is_commercial": false,
      "default_duration_days": 365
    }
  ]
}
```

#### Get Work Details
```http
GET /api/works/{master_id}
```

Response:
```json
{
  "success": true,
  "data": {
    "master_id": "mast_abc123",
    "artist_name": "Sarah Chen",
    "work_title": "Ethereal Dawn",
    "medium": "Oil on canvas",
    "dimensions": "48 x 36 inches",
    "creation_date": "2023-08-15",
    "capture_date": "2024-01-10",
    "certification_url": "https://ipfs.io/ipfs/Qm...",
    "blockchain_network": "polygon",
    "token_id": 42,
    "provenance_hash": "4f3b2c1...",
    "available_files": [
      {"format": "tiff", "resolution": "12000x9000", "size_mb": 850},
      {"format": "jpg2k", "resolution": "7680x4320", "size_mb": 120},
      {"format": "jpg2k", "resolution": "3840x2160", "size_mb": 35}
    ]
  }
}
```

#### Calculate License Fee
```http
POST /api/enterprise/calculate-fee
Content-Type: application/json

{
  "license_type_code": "digital_display",
  "client_type": "museum",
  "is_exclusive": false,
  "duration_days": 365,
  "territory": "regional"
}
```

Response:
```json
{
  "success": true,
  "data": {
    "base_price_cents": 150000,
    "client_type_multiplier": 1.5,
    "territory_multiplier": 1.5,
    "total_fee_cents": 337500,
    "breakdown": {
      "base": 150000,
      "client_adjustment": 75000,
      "territory": 112500
    }
  }
}
```

#### Create License Agreement
```http
POST /api/enterprise/licenses
Content-Type: application/json
Authorization: Bearer YOUR_TOKEN

{
  "master_id": "mast_abc123",
  "client_id": "cli_xyz789",
  "license_type_code": "digital_display",
  "territory": "regional",
  "duration_days": 365
}
```

Response:
```json
{
  "success": true,
  "data": {
    "agreement_id": "lic_def456",
    "status": "draft",
    "license_fee_cents": 337500,
    "start_date": "2024-01-15T00:00:00Z",
    "end_date": "2025-01-15T00:00:00Z"
  }
}
```

#### Track Usage
```http
POST /api/enterprise/usage/track
Content-Type: application/json
Authorization: Bearer YOUR_TOKEN

{
  "agreement_id": "lic_def456",
  "usage_type": "digital_display",
  "usage_metadata": {
    "location": "Gallery 3, Modern Art Wing",
    "display_start": "2024-01-15T09:00:00Z",
    "display_end": "2024-01-15T17:00:00Z",
    "impressions": 3200
  }
}
```

Response:
```json
{
  "success": true,
  "data": {
    "tracking_id": "usg_ghi789",
    "total_usage": 1,
    "usage_limit": null,
    "remaining_usage": null
  }
}
```

#### Get Analytics
```http
GET /api/enterprise/usage/{agreement_id}/stats
Authorization: Bearer YOUR_TOKEN
```

Response:
```json
{
  "success": true,
  "data": {
    "total_usage": 247,
    "usage_limit": null,
    "remaining_usage": null,
    "last_usage": "2024-01-20T15:30:00Z",
    "top_locations": [
      {"location": "Gallery 3", "count": 145},
      {"location": "Lobby Display", "count": 102}
    ],
    "total_impressions": 89450
  }
}
```

---

### Webhooks

**Available Events**:
- `license.created` - New license agreement created
- `license.activated` - License payment processed, now active
- `license.expired` - License reached end date
- `license.renewed` - License automatically renewed
- `usage.limit_warning` - Usage approaching limit (80%)
- `usage.limit_exceeded` - Usage limit exceeded

**Setup**:
```http
POST /api/webhooks
Content-Type: application/json
Authorization: Bearer YOUR_TOKEN

{
  "url": "https://your-museum.com/webhooks/efa-arc",
  "events": ["license.activated", "usage.limit_warning"],
  "secret": "your_webhook_secret"
}
```

**Payload Example**:
```json
{
  "event": "license.activated",
  "timestamp": "2024-01-15T10:30:00Z",
  "data": {
    "agreement_id": "lic_def456",
    "master_id": "mast_abc123",
    "client_id": "cli_xyz789",
    "license_fee_cents": 337500
  },
  "signature": "sha256=a7f8d9e..."
}
```

---

## Security & Compliance

### Data Protection

**Encryption in Transit**:
- TLS 1.3 for all API calls
- Certificate pinning for mobile/desktop apps
- Perfect forward secrecy (PFS)

**Encryption at Rest**:
- AES-256 for all stored files
- Encrypted database fields for sensitive data
- Hardware Security Modules (HSM) for key management

**Compliance**:
- SOC 2 Type II (in progress, expected Q2 2024)
- GDPR compliant (EU museums)
- CCPA compliant (California museums)
- HIPAA-ready (healthcare facilities)

---

### Access Control

**Role-Based Permissions**:
- **Admin**: Full access, user management, billing
- **Curator**: Browse works, create licenses, view analytics
- **Technician**: Download files, view calibration data
- **Viewer**: Read-only access to analytics

**Multi-Factor Authentication (MFA)**:
- TOTP (Google Authenticator, Authy)
- SMS (optional)
- Hardware keys (YubiKey, Titan)

**IP Whitelisting**:
- Restrict API access to museum network
- Multiple IP ranges supported
- Dynamic IPs supported via VPN

**Audit Logs**:
- All actions logged with timestamp, user, IP
- 90-day retention (longer available)
- Exportable for compliance reviews

---

### Disaster Recovery

**Backup Strategy**:
- Daily full backups (30-day retention)
- Hourly incremental backups (7-day retention)
- Geographic redundancy (3 AWS regions)
- Automated backup verification

**Recovery Objectives**:
- RTO (Recovery Time Objective): 4 hours
- RPO (Recovery Point Objective): 1 hour
- Annual DR testing

**Business Continuity**:
- Failover to backup region (automatic)
- CDN ensures file availability during outages
- Status page: status.efa-arc.com

---

## Network Requirements

### Bandwidth

**Recommended**:
- Download: 100 Mbps minimum (1 Gbps preferred)
- Upload: 10 Mbps minimum
- Latency: < 100ms to nearest CDN edge

**Usage Estimates**:
- Initial catalog download: 50-500 GB (one-time)
- Monthly content rotation: 10-100 GB
- Analytics/API: < 1 GB/month

### Firewall Rules

**Outbound** (required):
- HTTPS (TCP 443) to *.efa-arc.com
- HTTPS (TCP 443) to CDN (*.cloudfront.net, *.fastly.net)
- HTTPS (TCP 443) to IPFS gateways (*.ipfs.io, *.pinata.cloud)
- Blockchain RPC (TCP 443) to polygon-rpc.com, eth-mainnet.g.alchemy.com

**Inbound** (optional):
- Webhook callbacks (TCP 443 from 52.0.0.0/8, 54.0.0.0/8)

**No ports blocked**:
- Standard HTTP/HTTPS only, no exotic protocols

---

## Support & Maintenance

### Support Channels

**Included with All Plans**:
- Email: support@efa-arc.com (24-hour response)
- Phone: [Insert] (business hours)
- Video Call: Scheduled support sessions
- Knowledge Base: docs.efa-arc.com

**Premium Support** (+$500/month):
- 24/7 phone support
- 4-hour response time
- Dedicated Slack channel
- Priority bug fixes

---

### Maintenance Windows

**Scheduled Maintenance**:
- First Sunday of each month, 2:00 AM - 6:00 AM EST
- Advance notice: 7 days via email
- No impact to file delivery (CDN remains active)
- API may have brief interruptions

**Emergency Maintenance**:
- Rare, only for critical security issues
- 24-hour advance notice when possible
- Status updates: status.efa-arc.com

---

### System Status

**Real-Time Monitoring**:
- API uptime: status.efa-arc.com/api
- CDN uptime: status.efa-arc.com/cdn
- Blockchain sync: status.efa-arc.com/blockchain

**Historical Data**:
- 99.9% uptime SLA
- 30-day rolling average
- Incident post-mortems published

---

### Software Updates

**Platform Updates**:
- New features: Quarterly releases
- Bug fixes: Weekly patches
- Security patches: Immediate deployment
- No museum action required (cloud-hosted)

**API Versioning**:
- Current: v1
- Backward compatibility: 12 months minimum
- Deprecation notices: 6 months advance
- Migration guides provided

---

## Appendix: Quick Reference

### File Format Summary

| Use Case | Format | Resolution | Color Space | File Size |
|----------|--------|------------|-------------|-----------|
| Archive | TIFF 16-bit | 12K | ProPhoto RGB | 200 MB - 1.5 GB |
| 4K Display | JPEG 2000 | 3840×2160 | sRGB | 15-40 MB |
| 8K Display | JPEG 2000 | 7680×4320 | sRGB/P3 | 60-150 MB |
| Projection | DCP/ProRes | 2K/4K | DCI-P3 | Varies |
| Web | JPEG/WebP | 1080p-4K | sRGB | < 2 MB |

### Blockchain Summary

| Network | Fee | Speed | Security | Use Case |
|---------|-----|-------|----------|----------|
| Polygon | $0.01 | 2 sec | High | Default, most licenses |
| Ethereum L2 | $0.50 | 10 sec | Very High | Premium works |
| Ethereum | $5-50 | 2 min | Maximum | Ultra-premium |

### API Quick Start

1. Get API key: dashboard.efa-arc.com/api-keys
2. Test endpoint: `curl -H "Authorization: Bearer YOUR_KEY" https://api.efa-arc.com/v1/works`
3. Read docs: docs.efa-arc.com/api
4. Contact support: support@efa-arc.com

---

**Questions?** Contact our technical team: support@efa-arc.com

*EFA | ARC Studios | Technical Excellence. Museum-Grade Quality.*
