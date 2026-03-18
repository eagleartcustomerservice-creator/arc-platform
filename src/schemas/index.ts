// JSON Schemas for ARC domain validation using AJV

export const createMasterAssetSchema = {
  $id: 'createMasterAsset',
  type: 'object',
  required: ['master_id', 'title', 'creator_person_id', 'era_id', 'asset_kind'],
  properties: {
    master_id: {
      type: 'string',
      minLength: 1,
      description: 'Unique identifier for the master asset',
    },
    asset_id: {
      type: 'string',
      format: 'uri',
      description: 'URI identifier for the asset',
    },
    title: {
      type: 'string',
      minLength: 1,
      maxLength: 500,
      description: 'Title of the artwork or asset',
    },
    creator_person_id: {
      type: 'string',
      minLength: 1,
      description: 'Reference to the artist/creator person_id',
    },
    era_id: {
      type: 'string',
      minLength: 1,
      description: 'Era identifier for lifecycle management',
    },
    asset_kind: {
      type: 'string',
      enum: ['master_capture', 'standard_scan', 'digital_born', 'archival_restoration'],
      description: 'Classification of the asset type',
    },
    resolution: {
      type: 'string',
      pattern: '^\\d+x\\d+$',
      description: "Resolution in format WxH (e.g., '8192x5464')",
    },
    capture_date: {
      type: 'string',
      format: 'date-time',
      description: 'ISO 8601 date when asset was captured',
    },
    state: {
      type: 'string',
      enum: ['captured', 'mastered', 'activated', 'distributed', 'archived'],
      default: 'captured',
    },
    lifecycle_phase: {
      type: 'string',
      enum: ['active_circulation', 'restricted_circulation', 'dormant', 'archived', 'historical_anchor'],
      default: 'active_circulation',
    },
    artist_name: {
      type: 'string',
      maxLength: 500,
      description: 'Artist name in "Last, First" format',
    },
    original_width_in: {
      type: 'number',
      minimum: 0,
      description: 'Original artwork width in inches',
    },
    original_height_in: {
      type: 'number',
      minimum: 0,
      description: 'Original artwork height in inches',
    },
  },
  additionalProperties: false,
};

export const certifyMasterAssetSchema = {
  $id: 'certifyMasterAsset',
  type: 'object',
  required: ['certification_id', 'asset_digest'],
  properties: {
    certification_id: {
      type: 'string',
      minLength: 1,
      description: 'EFA certification identifier',
    },
    asset_digest: {
      type: 'string',
      pattern: '^[a-fA-F0-9]{64}$',
      description: 'SHA-256 hash of the asset content',
    },
    color_managed: {
      type: 'boolean',
      description: 'Whether color management has been applied',
    },
    optical_precision_level: {
      type: 'integer',
      minimum: 1,
      maximum: 5,
      description: 'EFA Optical Precision Certification level (1-5)',
    },
    state: {
      type: 'string',
      enum: ['mastered'],
      description: "State transition for certification (must be 'mastered')",
    },
  },
  additionalProperties: false,
};

export const createTokenSchema = {
  $id: 'createToken',
  type: 'object',
  required: ['token_id', 'master_id', 'edition_type'],
  properties: {
    token_id: {
      type: 'string',
      minLength: 1,
      description: 'Unique identifier for the token',
    },
    master_id: {
      type: 'string',
      minLength: 1,
      description: 'Reference to the master asset',
    },
    edition_type: {
      type: 'string',
      enum: ['open', 'limited', 'master'],
      description: 'Type of edition (open, limited, or master)',
    },
    edition_size: {
      type: ['integer', 'null'],
      minimum: 1,
      description: 'Total edition size (required for limited/master, null for open)',
    },
    edition_number: {
      type: ['integer', 'null'],
      minimum: 1,
      description: 'Specific edition number (1/100, etc.)',
    },
    scarcity_multiplier: {
      type: 'number',
      minimum: 0.1,
      maximum: 100,
      default: 1.0,
      description: 'Price multiplier based on scarcity',
    },
    rights_tier: {
      type: 'string',
      enum: ['personal', 'commercial', 'institutional', 'full_transfer'],
      description: 'Rights tier associated with this token',
    },
    price_usd: {
      type: 'number',
      minimum: 0,
      description: 'Base price in USD',
    },
    royalty_percentage: {
      type: 'number',
      minimum: 0,
      maximum: 50,
      default: 10.0,
      description: 'Artist royalty percentage on resale',
    },
    owner_person_id: {
      type: ['string', 'null'],
      description: 'Initial owner (typically the artist)',
    },
  },
  additionalProperties: false,
};

export const reserveTokenSchema = {
  $id: 'reserveToken',
  type: 'object',
  required: ['status'],
  properties: {
    status: {
      type: 'string',
      enum: ['reserved', 'sold', 'burned', 'locked', 'minted'],
      description: 'New status for the token',
    },
    owner_person_id: {
      type: ['string', 'null'],
      description: "New owner if status is 'sold'",
    },
  },
  additionalProperties: false,
};

export const createListingSchema = {
  $id: 'createListing',
  type: 'object',
  required: ['token_id', 'price_usd'],
  properties: {
    token_id: {
      type: 'string',
      minLength: 1,
      description: 'Token ID to list',
    },
    price_usd: {
      type: 'number',
      exclusiveMinimum: 0,
      description: 'Listing price in USD',
    },
    listing_type: {
      type: 'string',
      enum: ['fixed_price', 'auction', 'offer'],
      default: 'fixed_price',
    },
    expires_at: {
      type: ['string', 'null'],
      format: 'date-time',
      description: 'Optional listing expiry timestamp',
    },
  },
  additionalProperties: false,
};

export const createPrintOrderSchema = {
  $id: 'createPrintOrder',
  type: 'object',
  required: ['order_id', 'requester_person_id', 'print_size', 'paper_type'],
  properties: {
    order_id: {
      type: 'string',
      minLength: 1,
      description: 'Unique identifier for the print order',
    },
    marketplace_order_id: {
      type: ['string', 'null'],
      description: 'Optional: link to a settled marketplace order',
    },
    token_id: {
      type: ['string', 'null'],
      description: 'Token ID if printing a tokenized edition',
    },
    master_id: {
      type: ['string', 'null'],
      description: 'Master asset ID if printing directly',
    },
    requester_person_id: {
      type: 'string',
      minLength: 1,
      description: 'Person requesting the print',
    },
    quantity: {
      type: 'integer',
      minimum: 1,
      maximum: 100,
      default: 1,
      description: 'Number of prints',
    },
    print_size: {
      type: 'string',
      pattern: '^\\d+x\\d+$',
      description: "Print dimensions (e.g., '16x20', '24x36')",
    },
    paper_type: {
      type: 'string',
      enum: ['fine_art_matte', 'metallic', 'canvas', 'archival_glossy', 'baryta'],
      description: 'Type of paper for printing',
    },
    finish: {
      type: 'string',
      enum: ['glossy', 'matte', 'satin'],
      default: 'matte',
      description: 'Finish type',
    },
  },
  additionalProperties: false,
};

export const createCaptureSessionSchema = {
  $id: 'createCaptureSession',
  type: 'object',
  required: ['master_id'],
  properties: {
    master_id: {
      type: 'string',
      minLength: 1,
      description: 'Master asset ID for this capture session',
    },
    session_type: {
      type: 'string',
      enum: ['museum_grade', 'standard', 'quick_scan'],
      default: 'standard',
      description: 'Type of capture session',
    },
    equipment_manifest: {
      type: 'object',
      properties: {
        camera: { type: 'string' },
        lens: { type: 'string' },
        lighting: { type: 'string' },
        tripod: { type: 'string' },
        color_checker: { type: 'string' },
      },
      description: 'Equipment used in capture session',
    },
    color_calibration_id: {
      type: 'string',
      description: 'Color calibration reference ID',
    },
    notes: {
      type: 'string',
      maxLength: 5000,
      description: 'Session notes',
    },
  },
  additionalProperties: false,
};

export const createQCCheckpointSchema = {
  $id: 'createQCCheckpoint',
  type: 'object',
  required: ['checkpoint_type', 'passed'],
  properties: {
    checkpoint_type: {
      type: 'string',
      enum: ['color_accuracy', 'sharpness', 'exposure', 'alignment', 'resolution', 'grain'],
      description: 'Type of quality control checkpoint',
    },
    passed: {
      type: 'boolean',
      description: 'Whether the checkpoint passed',
    },
    score: {
      type: 'number',
      minimum: 0,
      maximum: 100,
      description: 'QC score (0-100)',
    },
    notes: {
      type: 'string',
      maxLength: 2000,
      description: 'Checkpoint notes',
    },
  },
  additionalProperties: false,
};

export const createMetadataSchema = {
  $id: 'createMetadata',
  type: 'object',
  required: ['metadata_type', 'key', 'value'],
  properties: {
    metadata_type: {
      type: 'string',
      enum: ['descriptive', 'technical', 'rights', 'provenance'],
      description: 'Type of metadata',
    },
    key: {
      type: 'string',
      minLength: 1,
      maxLength: 100,
      description: 'Metadata key',
    },
    value: {
      description: 'Metadata value (string, number, date, or JSON object)',
    },
    value_type: {
      type: 'string',
      enum: ['string', 'number', 'date', 'json'],
      default: 'string',
      description: 'Value type',
    },
    source: {
      type: 'string',
      description: "Source of metadata (person_id, 'ai', 'import', etc.)",
    },
    confidence: {
      type: 'number',
      minimum: 0,
      maximum: 1,
      description: 'Confidence score for AI-derived metadata',
    },
  },
  additionalProperties: false,
};

export const createProvenanceEventSchema = {
  $id: 'createProvenanceEvent',
  type: 'object',
  required: ['event_type', 'event_date'],
  properties: {
    event_type: {
      type: 'string',
      enum: ['creation', 'transfer', 'exhibition', 'publication', 'restoration', 'sale', 'acquisition', 'loan'],
      description: 'Type of provenance event',
    },
    event_date: {
      type: 'string',
      format: 'date-time',
      description: 'When the event occurred',
    },
    location: {
      type: 'string',
      maxLength: 500,
      description: 'Physical location',
    },
    parties_involved: {
      type: 'array',
      items: { type: 'string' },
      description: 'Array of person_ids involved',
    },
    documentation: {
      type: 'string',
      maxLength: 5000,
      description: 'Supporting evidence and references',
    },
  },
  additionalProperties: false,
};

export const issueCertificationSchema = {
  $id: 'issueCertification',
  type: 'object',
  required: [
    'master_id',
    'color_accuracy_delta_e',
    'resolution_ppi',
    'light_temperature',
    'color_profile',
    'camera_system',
  ],
  properties: {
    master_id: {
      type: 'string',
      minLength: 1,
      description: 'Master asset ID to certify',
    },
    light_temperature: {
      type: 'number',
      minimum: 2000,
      maximum: 10000,
      description: 'Light temperature in Kelvin',
    },
    color_profile: {
      type: 'string',
      minLength: 1,
      description: 'Color profile used (e.g., Adobe RGB, ProPhoto RGB)',
    },
    camera_system: {
      type: 'string',
      minLength: 1,
      description: 'Camera system used for capture',
    },
    lens_spec: {
      type: 'string',
      description: 'Lens specification',
    },
    polarization_applied: {
      type: 'boolean',
      default: false,
      description: 'Whether polarization was applied',
    },
    dynamic_range_stops: {
      type: 'number',
      minimum: 8,
      maximum: 20,
      description: 'Dynamic range in stops',
    },
    color_accuracy_delta_e: {
      type: 'number',
      minimum: 0,
      maximum: 10,
      description: 'Color accuracy (Delta-E, lower is better)',
    },
    resolution_ppi: {
      type: 'number',
      minimum: 72,
      maximum: 1200,
      description: 'Resolution in pixels per inch',
    },
    sharpness_score: {
      type: 'number',
      minimum: 0,
      maximum: 100,
      description: 'Sharpness score (0-100)',
    },
    grain_preservation_score: {
      type: 'number',
      minimum: 0,
      maximum: 100,
      description: 'Grain preservation score (0-100)',
    },
    print_authorized: {
      type: 'boolean',
      default: true,
      description: 'Whether printing is authorized',
    },
    max_edition_size: {
      type: 'number',
      minimum: 1,
      description: 'Maximum edition size for prints',
    },
    commercial_license_eligible: {
      type: 'boolean',
      default: false,
      description: 'Whether commercial licensing is eligible',
    },
  },
  additionalProperties: false,
};
