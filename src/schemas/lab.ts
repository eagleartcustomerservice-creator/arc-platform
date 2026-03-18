/**
 * JSON Schema definitions for lab routes
 *
 * Covers: queue claim, start-printing, QC pass/fail,
 * pack, create-shipment, mark-shipped, complete, reprint, fail.
 */

export const labQcBodySchema = {
  $id: 'labQcBody',
  type: 'object',
  properties: {
    defect_codes: {
      type: 'array',
      items: { type: 'string' },
      description: 'Array of defect codes if any',
    },
    notes: {
      type: 'string',
      maxLength: 5000,
      description: 'QC inspector notes',
    },
  },
  additionalProperties: false,
};

export const labCreateShipmentSchema = {
  $id: 'labCreateShipment',
  type: 'object',
  required: ['carrier', 'tracking_number'],
  properties: {
    carrier: {
      type: 'string',
      minLength: 1,
      maxLength: 100,
      description: 'Shipping carrier (e.g., UPS, FedEx, USPS)',
    },
    tracking_number: {
      type: 'string',
      minLength: 1,
      maxLength: 200,
      description: 'Carrier tracking number',
    },
    label_ref: {
      type: 'string',
      maxLength: 500,
      description: 'Optional reference to shipping label',
    },
    metadata: {
      type: 'object',
      description: 'Optional metadata for the shipment',
    },
  },
  additionalProperties: false,
};

export const labReprintSchema = {
  $id: 'labReprint',
  type: 'object',
  properties: {
    priority: {
      type: 'integer',
      minimum: 0,
      maximum: 100,
      description: 'Priority level for the reprint job',
    },
    reason: {
      type: 'string',
      maxLength: 1000,
      description: 'Reason for reprint',
    },
    note: {
      type: 'string',
      maxLength: 5000,
      description: 'Additional notes',
    },
  },
  additionalProperties: false,
};

export const labFailSchema = {
  $id: 'labFail',
  type: 'object',
  properties: {
    error: {
      type: 'string',
      maxLength: 2000,
      description: 'Error description',
    },
  },
  additionalProperties: false,
};

export const labCancelIntentSchema = {
  $id: 'labCancelIntent',
  type: 'object',
  properties: {
    reason: {
      type: 'string',
      maxLength: 1000,
      description: 'Reason for cancellation',
    },
  },
  additionalProperties: false,
};
