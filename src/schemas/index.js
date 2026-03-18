// JSON Schemas for ARC domain validation using AJV
export const createMasterAssetSchema = {
    $id: "createMasterAsset",
    type: "object",
    required: ["master_id", "title", "creator_person_id", "era_id", "asset_kind"],
    properties: {
        master_id: {
            type: "string",
            minLength: 1,
            description: "Unique identifier for the master asset"
        },
        asset_id: {
            type: "string",
            format: "uri",
            description: "URI identifier for the asset"
        },
        title: {
            type: "string",
            minLength: 1,
            maxLength: 500,
            description: "Title of the artwork or asset"
        },
        creator_person_id: {
            type: "string",
            minLength: 1,
            description: "Reference to the artist/creator person_id"
        },
        era_id: {
            type: "string",
            minLength: 1,
            description: "Era identifier for lifecycle management"
        },
        asset_kind: {
            type: "string",
            enum: ["master_capture", "standard_scan", "digital_born", "archival_restoration"],
            description: "Classification of the asset type"
        },
        resolution: {
            type: "string",
            pattern: "^\\d+x\\d+$",
            description: "Resolution in format WxH (e.g., '8192x5464')"
        },
        capture_date: {
            type: "string",
            format: "date-time",
            description: "ISO 8601 date when asset was captured"
        },
        state: {
            type: "string",
            enum: ["captured", "mastered", "activated", "distributed", "archived"],
            default: "captured"
        },
        lifecycle_phase: {
            type: "string",
            enum: ["active_circulation", "restricted_circulation", "dormant", "archived", "historical_anchor"],
            default: "active_circulation"
        }
    },
    additionalProperties: false
};
export const certifyMasterAssetSchema = {
    $id: "certifyMasterAsset",
    type: "object",
    required: ["certification_id", "asset_digest"],
    properties: {
        certification_id: {
            type: "string",
            minLength: 1,
            description: "EFA certification identifier"
        },
        asset_digest: {
            type: "string",
            pattern: "^[a-fA-F0-9]{64}$",
            description: "SHA-256 hash of the asset content"
        },
        color_managed: {
            type: "boolean",
            description: "Whether color management has been applied"
        },
        optical_precision_level: {
            type: "integer",
            minimum: 1,
            maximum: 5,
            description: "EFA Optical Precision Certification level (1-5)"
        },
        state: {
            type: "string",
            enum: ["mastered"],
            description: "State transition for certification (must be 'mastered')"
        }
    },
    additionalProperties: false
};
export const createTokenSchema = {
    $id: "createToken",
    type: "object",
    required: ["token_id", "master_id", "edition_type"],
    properties: {
        token_id: {
            type: "string",
            minLength: 1,
            description: "Unique identifier for the token"
        },
        master_id: {
            type: "string",
            minLength: 1,
            description: "Reference to the master asset"
        },
        edition_type: {
            type: "string",
            enum: ["open", "limited", "master"],
            description: "Type of edition (open, limited, or master)"
        },
        edition_size: {
            type: ["integer", "null"],
            minimum: 1,
            description: "Total edition size (required for limited/master, null for open)"
        },
        edition_number: {
            type: ["integer", "null"],
            minimum: 1,
            description: "Specific edition number (1/100, etc.)"
        },
        scarcity_multiplier: {
            type: "number",
            minimum: 0.1,
            maximum: 100,
            default: 1.0,
            description: "Price multiplier based on scarcity"
        },
        rights_tier: {
            type: "string",
            enum: ["personal", "commercial", "institutional", "full_transfer"],
            description: "Rights tier associated with this token"
        },
        price_usd: {
            type: "number",
            minimum: 0,
            description: "Base price in USD"
        },
        royalty_percentage: {
            type: "number",
            minimum: 0,
            maximum: 50,
            default: 10.0,
            description: "Artist royalty percentage on resale"
        },
        owner_person_id: {
            type: ["string", "null"],
            description: "Initial owner (typically the artist)"
        }
    },
    additionalProperties: false
};
export const reserveTokenSchema = {
    $id: "reserveToken",
    type: "object",
    required: ["status"],
    properties: {
        status: {
            type: "string",
            enum: ["reserved", "sold", "burned", "locked", "minted"],
            description: "New status for the token"
        },
        owner_person_id: {
            type: ["string", "null"],
            description: "New owner if status is 'sold'"
        }
    },
    additionalProperties: false
};
export const createPrintOrderSchema = {
    $id: "createPrintOrder",
    type: "object",
    required: ["order_id", "requester_person_id", "print_size", "paper_type"],
    properties: {
        order_id: {
            type: "string",
            minLength: 1,
            description: "Unique identifier for the print order"
        },
        marketplace_order_id: {
            type: ["string", "null"],
            description: "Optional: link to a settled marketplace order"
        },
        token_id: {
            type: ["string", "null"],
            description: "Token ID if printing a tokenized edition"
        },
        master_id: {
            type: ["string", "null"],
            description: "Master asset ID if printing directly"
        },
        requester_person_id: {
            type: "string",
            minLength: 1,
            description: "Person requesting the print"
        },
        quantity: {
            type: "integer",
            minimum: 1,
            maximum: 100,
            default: 1,
            description: "Number of prints"
        },
        print_size: {
            type: "string",
            pattern: "^\\d+x\\d+$",
            description: "Print dimensions (e.g., '16x20', '24x36')"
        },
        paper_type: {
            type: "string",
            enum: ["fine_art_matte", "metallic", "canvas", "archival_glossy", "baryta"],
            description: "Type of paper for printing"
        },
        finish: {
            type: "string",
            enum: ["glossy", "matte", "satin"],
            default: "matte",
            description: "Finish type"
        }
    },
    additionalProperties: false
};
