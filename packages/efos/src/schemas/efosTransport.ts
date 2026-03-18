/**
 * EFOS Transport Profile — JSON Schemas for route validation
 */

export const createTransportProfileSchema = {
  $id: 'CreateTransportProfile',
  type: 'object',
  required: ['printer_model', 'driver', 'connection', 'media_key', 'dpi_x', 'dpi_y'],
  additionalProperties: false,
  properties: {
    printer_model: { type: 'string', minLength: 1 },
    driver: { type: 'string', minLength: 1 },
    connection: { type: 'string', enum: ['usb', 'network', 'cups'] },
    media_key: { type: 'string', minLength: 1 },
    dpi_x: { type: 'integer', enum: [300, 360, 600] },
    dpi_y: { type: 'integer', enum: [300, 360, 600] },
    raster_format: { type: 'string', default: 'rgb8' },
    lp_options_json: { type: 'string' },
    pdf_media_box_width_pt: { type: 'number', minimum: 0 },
    pdf_media_box_height_pt: { type: 'number', minimum: 0 },
    description: { type: 'string' },
  },
} as const;

export const listTransportProfilesSchema = {
  $id: 'ListTransportProfiles',
  type: 'object',
  additionalProperties: false,
  properties: {
    status: { type: 'string', enum: ['draft', 'active', 'deprecated', 'revoked'] },
    printer_model: { type: 'string' },
  },
} as const;
