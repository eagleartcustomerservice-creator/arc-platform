/**
 * Integration Tests for ARC Core Domain Routes
 * 
 * Tests the complete mutation pipeline:
 * - Master asset creation and certification
 * - Token minting and status management
 * - Print orders
 * - Authorization and validation
 * - Lifecycle transitions
 * - Batch operations
 */

import { buildServer } from '../dist-app/server.js';
import { CAPABILITIES } from '../dist-app/auth/capabilities.js';
import { generateToken } from '../dist-app/auth/token.js';
import { randomUUID } from 'crypto';

// Generate real JWT token for testing
const TEST_TOKEN = generateToken(
  'test-artist-1',
  [
    CAPABILITIES.OPS_MASTER_ASSETS_READ,
    CAPABILITIES.OPS_MASTER_ASSETS_CREATE,
    CAPABILITIES.OPS_MASTER_ASSETS_UPDATE,
    CAPABILITIES.OPS_MASTER_ASSETS_ADMIN,
    CAPABILITIES.OPS_TOKENS_READ,
    CAPABILITIES.OPS_TOKENS_CREATE,
    CAPABILITIES.OPS_TOKENS_UPDATE,
    CAPABILITIES.OPS_PRINT_ORDERS_READ,
    CAPABILITIES.OPS_PRINT_ORDERS_CREATE,
    CAPABILITIES.OPS_METRICS_READ,
    CAPABILITIES.OPS_MARKETPLACE_SETTLE,
    CAPABILITIES.MARKETPLACE_CART_CREATE,
    CAPABILITIES.MARKETPLACE_CART_UPDATE,
    CAPABILITIES.MARKETPLACE_CHECKOUT_CREATE,
    CAPABILITIES.MARKETPLACE_CHECKOUT_UPDATE,
  ],
  ['admin'],
  'pro',
  'test@example.com'
);

const SELLER_LISTING_TOKEN = generateToken(
  'artist1',
  [
    CAPABILITIES.OPS_LISTINGS_CREATE,
    CAPABILITIES.OPS_LISTINGS_UPDATE
  ],
  ['artist'],
  'established',
  'artist1@example.com'
);

const LAB_TOKEN = generateToken(
  'tech1',
  [
    CAPABILITIES.LAB_QUEUE_READ,
    CAPABILITIES.LAB_QUEUE_UPDATE
  ],
  ['lab_technician'],
  'established',
  'lab@example.com'
);

async function runTests() {
  process.env.NODE_ENV = 'test';
  process.env.PRINT_PROVIDER = 'internal';
  process.env.PRINT_FAIL_OPEN = 'true';
  process.env.AUTH_BOOTSTRAP_SECRET = 'test-bootstrap-secret-2026';
  const testPassword = 'Artist1!SecurePass';
  console.log('🧪 Starting ARC Core Integration Tests\n');
  
  const app = await buildServer();
  
  try {
    let issuedQueueId: string | null = null;
    let issuedPrintOrderId: string | null = null;
    // Setup: Insert test people and eras
    const db = (app as any).db;
    db.prepare(`
      INSERT OR IGNORE INTO people (person_id, full_name, identity_type, created_at, updated_at)
      VALUES 
        ('test-artist-1', 'Test Artist', 'artist', datetime('now'), datetime('now')),
        ('artist1', 'Artist One', 'artist', datetime('now'), datetime('now'))
    `).run();
    
    db.prepare(`
      INSERT OR IGNORE INTO eras (era_id, status)
      VALUES ('era1', 'active')
    `).run();

    // Bootstrap credentials for auth token issuance tests
    const bootstrapRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/password/bootstrap',
      headers: {
        'x-auth-bootstrap': process.env.AUTH_BOOTSTRAP_SECRET!
      },
      payload: {
        person_id: 'artist1',
        password: testPassword
      }
    });

    if (bootstrapRes.statusCode !== 200) {
      console.log('✗ Failed to bootstrap credentials:', bootstrapRes.statusCode, bootstrapRes.body);
    }
    
    // Test 1: Health check
    console.log('Test 1: Health check...');
    const healthRes = await app.inject({
      method: 'GET',
      url: '/health'
    });
    
    if (healthRes.statusCode === 200) {
      console.log('✓ Health check passed');
    } else {
      console.log('✗ Health check failed:', healthRes.statusCode);
    }

    // Test 2: Metrics endpoint
    console.log('\nTest 2: Metrics endpoint...');
    const metricsRes = await app.inject({
      method: 'GET',
      url: '/metrics/json',
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      }
    });
    
    if (metricsRes.statusCode === 200) {
      const metrics = JSON.parse(metricsRes.body);
      console.log('✓ Metrics endpoint accessible');
      console.log('  Uptime:', Math.floor(metrics.metrics.uptime / 1000), 'seconds');
    } else {
      console.log('✗ Metrics endpoint failed');
    }

    // Test 3: Refresh token rotation
    console.log('\nTest 3: Refresh token rotation...');
    const authRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/token',
      payload: {
        person_id: 'artist1',
        tier: 'established',
        email: 'artist1@example.com',
        password: testPassword
      }
    });

    if (authRes.statusCode === 200) {
      const data = JSON.parse(authRes.body);
      const refreshToken = data.refresh_token;

      const refreshRes = await app.inject({
        method: 'POST',
        url: '/v1/auth/refresh',
        payload: { refresh_token: refreshToken }
      });

      if (refreshRes.statusCode === 200) {
        const refreshed = JSON.parse(refreshRes.body);
        console.log('✓ Refresh token rotated');

        const replayRes = await app.inject({
          method: 'POST',
          url: '/v1/auth/refresh',
          payload: { refresh_token: refreshToken }
        });

        if (replayRes.statusCode === 401) {
          console.log('✓ Refresh token reuse detected');
        } else {
          console.log('✗ Refresh token reuse was not blocked:', replayRes.statusCode);
        }

        const logoutRes = await app.inject({
          method: 'POST',
          url: '/v1/auth/logout',
          payload: { refresh_token: refreshed.refresh_token }
        });

        if (logoutRes.statusCode === 200) {
          const postLogoutRes = await app.inject({
            method: 'POST',
            url: '/v1/auth/refresh',
            payload: { refresh_token: refreshed.refresh_token }
          });

          if (postLogoutRes.statusCode === 401) {
            console.log('✓ Logout revoked session');
          } else {
            console.log('✗ Logout did not revoke session');
          }
        }

        const tokenHashRow = db.prepare(
          'SELECT token_hash FROM refresh_tokens WHERE session_id = ? ORDER BY issued_at DESC LIMIT 1'
        ).get(refreshed.session_id);

        if (tokenHashRow?.token_hash) {
          db.prepare('UPDATE refresh_tokens SET expires_at = ? WHERE token_hash = ?')
            .run(new Date(Date.now() - 1000).toISOString(), tokenHashRow.token_hash);

          const expiredRes = await app.inject({
            method: 'POST',
            url: '/v1/auth/refresh',
            payload: { refresh_token: refreshed.refresh_token }
          });

          if (expiredRes.statusCode === 401) {
            console.log('✓ Expired refresh rejected');
          } else {
            console.log('✗ Expired refresh was accepted');
          }
        }

        const parallelAuth = await app.inject({
          method: 'POST',
          url: '/v1/auth/token',
          payload: {
            person_id: 'artist1',
            tier: 'established',
            email: 'artist1@example.com',
            password: testPassword
          }
        });

        if (parallelAuth.statusCode === 200) {
          const pData = JSON.parse(parallelAuth.body);
          const pToken = pData.refresh_token;
          const [p1, p2] = await Promise.all([
            app.inject({ method: 'POST', url: '/v1/auth/refresh', payload: { refresh_token: pToken } }),
            app.inject({ method: 'POST', url: '/v1/auth/refresh', payload: { refresh_token: pToken } })
          ]);

          if ((p1.statusCode === 200 && p2.statusCode === 401) || (p2.statusCode === 200 && p1.statusCode === 401)) {
            console.log('✓ Parallel refresh race handled');
          } else {
            console.log('✗ Parallel refresh not handled:', p1.statusCode, p2.statusCode);
          }
        }
      } else {
        console.log('✗ Refresh token rotation failed:', refreshRes.statusCode);
      }
    } else {
      console.log('✗ Failed to issue auth token:', authRes.statusCode);
    }

    // Test 3: Create master asset (should fail without auth)
    console.log('\nTest 3: Create master asset without auth (should fail)...');
    const noAuthRes = await app.inject({
      method: 'POST',
      url: '/v1/ops/master-assets',
      payload: {
        master_id: 'test-asset-1',
        title: 'Test Artwork',
        creator_person_id: 'artist1',
        era_id: 'era1',
        asset_kind: 'master_capture'
      }
    });
    
    if (noAuthRes.statusCode === 401) {
      console.log('✓ Correctly rejected unauthorized request');
    } else {
      console.log('✗ Should have rejected unauthorized request, got:', noAuthRes.statusCode);
    }

    // Test 4: Create master asset with auth
    console.log('\nTest 4: Create master asset with auth...');
    const masterId = `master-${randomUUID()}`;
    const createRes = await app.inject({
      method: 'POST',
      url: '/v1/ops/master-assets',
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      },
      payload: {
        master_id: masterId,
        title: 'Test Digital Artwork',
        creator_person_id: 'artist1',
        era_id: 'era1',
        asset_kind: 'digital_born',
        resolution: '8192x5464',
        capture_date: new Date().toISOString()
      }
    });
    
    if (createRes.statusCode === 200) {
      const data = JSON.parse(createRes.body);
      console.log('✓ Master asset created:', masterId);
      console.log('  State:', data.data.state);
      console.log('  Certified:', data.data.is_certified);
    } else {
      console.log('✗ Failed to create master asset:', createRes.statusCode);
      console.log('  Body:', createRes.body);
    }

    // Test 5: Get master asset
    console.log('\nTest 5: Retrieve master asset...');
    const getRes = await app.inject({
      method: 'GET',
      url: `/v1/ops/master-assets/${masterId}`,
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      }
    });
    
    if (getRes.statusCode === 200) {
      const data = JSON.parse(getRes.body);
      console.log('✓ Master asset retrieved');
      console.log('  Title:', data.data.title);
      console.log('  Creator:', data.data.creator_name);
    } else {
      console.log('✗ Failed to retrieve master asset');
    }

    // Test 6: Certify master asset
    console.log('\nTest 6: Certify master asset...');
    // Seed CAPTURE-01 prerequisites (approved session + QC passed + at least one file)
    const captureSessionId = `session-${randomUUID()}`;
    const captureNow = new Date().toISOString();
    db.prepare(`
      INSERT INTO capture_sessions_v2 (
        session_id, master_id, photographer_person_id, session_type,
        status, started_at, completed_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      captureSessionId,
      masterId,
      'tech1',
      'museum_grade',
      'approved',
      captureNow,
      captureNow,
      captureNow
    );

    db.prepare(`
      INSERT INTO qc_checkpoints (
        checkpoint_id, session_id, inspector_person_id, checkpoint_type,
        passed, score, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      randomUUID(),
      captureSessionId,
      'tech1',
      'color_accuracy',
      1,
      98,
      null,
      captureNow
    );

    const captureFileId = randomUUID();
    db.prepare(`
      INSERT INTO asset_files (
        file_id, parent_file_id, master_id, session_id, file_role,
        file_path, file_size_bytes, resolution, color_profile,
        content_hash_sha256, content_hash_sha512, is_deprecated, uploaded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(
      captureFileId,
      null,
      masterId,
      captureSessionId,
      'raw_source',
      `/tmp/${captureFileId}.bin`,
      123,
      '8192x5464',
      'sRGB',
      'b'.repeat(64),
      'c'.repeat(128),
      captureNow
    );

    const certifyRes = await app.inject({
      method: 'PATCH',
      url: `/v1/ops/master-assets/${masterId}/certify`,
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      },
      payload: {
        certification_id: `cert-${randomUUID()}`,
        asset_digest: 'a'.repeat(64), // Mock SHA-256
        color_managed: true,
        optical_precision_level: 4
      }
    });
    
    if (certifyRes.statusCode === 200) {
      const data = JSON.parse(certifyRes.body);
      console.log('✓ Master asset certified');
      console.log('  Certification ID:', data.data.certification_id);
      console.log('  State:', data.data.state);
    } else {
      console.log('✗ Failed to certify master asset:', certifyRes.statusCode);
      console.log('  Body:', certifyRes.body);
    }

    // Test 7: Mint token
    console.log('\nTest 7: Mint a limited edition token...');
    const tokenId = `token-${randomUUID()}`;
    const mintRes = await app.inject({
      method: 'POST',
      url: '/v1/ops/tokens',
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      },
      payload: {
        token_id: tokenId,
        master_id: masterId,
        edition_type: 'limited',
        edition_size: 100,
        edition_number: 1,
        rights_tier: 'personal',
        price_usd: 500.00,
        royalty_percentage: 12.5
      }
    });
    
    if (mintRes.statusCode === 200) {
      const data = JSON.parse(mintRes.body);
      console.log('✓ Token minted:', tokenId);
      console.log('  Edition:', `${data.data.edition_number}/${data.data.edition_size}`);
      console.log('  Scarcity multiplier:', data.data.scarcity_multiplier);
    } else {
      console.log('✗ Failed to mint token:', mintRes.statusCode);
      console.log('  Body:', mintRes.body);
    }

    // Test 8: List tokens
    console.log('\nTest 8: List all tokens...');
    const listTokensRes = await app.inject({
      method: 'GET',
      url: `/v1/ops/tokens?master_id=${masterId}`,
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      }
    });
    
    if (listTokensRes.statusCode === 200) {
      const data = JSON.parse(listTokensRes.body);
      console.log('✓ Tokens listed:', data.data.length, 'token(s)');
      console.log('  Total count:', data.pagination.total);
    } else {
      console.log('✗ Failed to list tokens');
    }

    // Test 8b: Marketplace settlement creates print fulfillment intent(s)
    console.log('\nTest 8b: Marketplace settlement -> print_fulfillment_queue...');
    const marketplaceTokenId = `token-${randomUUID()}`;
    const mintMarketplaceTokenRes = await app.inject({
      method: 'POST',
      url: '/v1/ops/tokens',
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      },
      payload: {
        token_id: marketplaceTokenId,
        master_id: masterId,
        edition_type: 'limited',
        edition_size: 100,
        edition_number: 2,
        rights_tier: 'personal',
        price_usd: 250.0
      }
    });

    if (mintMarketplaceTokenRes.statusCode !== 200) {
      console.log('✗ Failed to mint marketplace token:', mintMarketplaceTokenRes.statusCode);
      console.log('  Body:', mintMarketplaceTokenRes.body);
    }

    const createListingRes = await app.inject({
      method: 'POST',
      url: '/v1/ops/listings',
      headers: {
        'Authorization': `Bearer ${SELLER_LISTING_TOKEN}`
      },
      payload: {
        token_id: marketplaceTokenId,
        price_usd: 250.0
      }
    });

    if (createListingRes.statusCode !== 201) {
      console.log('✗ Failed to create listing:', createListingRes.statusCode);
      console.log('  Body:', createListingRes.body);
    }

    const cartRes = await app.inject({
      method: 'POST',
      url: '/v1/marketplace/cart',
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      },
      payload: {
        person_id: 'test-artist-1'
      }
    });

    if (cartRes.statusCode !== 200) {
      console.log('✗ Failed to create cart:', cartRes.statusCode);
    } else {
      const cartData = JSON.parse(cartRes.body);
      const cartId = cartData.data.cart_id;

      const addItemRes = await app.inject({
        method: 'POST',
        url: `/v1/marketplace/cart/${cartId}/items`,
        headers: {
          'Authorization': `Bearer ${TEST_TOKEN}`
        },
        payload: {
          token_id: marketplaceTokenId,
          item_type: 'print_order',
          print_config: {
            size: '11x14',
            paper: 'fine_art_matte',
            finish: 'matte'
          }
        }
      });

      if (addItemRes.statusCode !== 200) {
        console.log('✗ Failed to add print item to cart:', addItemRes.statusCode);
        console.log('  Body:', addItemRes.body);
      } else {
        const checkoutRes = await app.inject({
          method: 'POST',
          url: '/v1/marketplace/checkout',
          headers: {
            'Authorization': `Bearer ${TEST_TOKEN}`
          },
          payload: {
            cart_id: cartId,
            person_id: 'test-artist-1',
            email: 'test@example.com',
            shipping_address: { line1: '123 Test St', city: 'Testville', state: 'CA', postal: '90000', country: 'US' }
          }
        });

        if (checkoutRes.statusCode !== 200) {
          console.log('✗ Failed to create checkout:', checkoutRes.statusCode);
          console.log('  Body:', checkoutRes.body);
        } else {
          const checkoutData = JSON.parse(checkoutRes.body);
          const checkoutId = checkoutData.data.session_id;

          // Buyer-driven completion should be blocked when Stripe is disabled (manual settlement is ops-only).
          const completeBlockedRes = await app.inject({
            method: 'POST',
            url: `/v1/marketplace/checkout/${checkoutId}/complete`,
            headers: {
              'Authorization': `Bearer ${TEST_TOKEN}`
            },
            payload: {
              payment_intent_id: `pi_${randomUUID()}`
            }
          });

          if (completeBlockedRes.statusCode !== 400) {
            console.log('✗ Expected manual settlement requirement:', completeBlockedRes.statusCode);
            console.log('  Body:', completeBlockedRes.body);
          }

          const manualSettleRes = await app.inject({
            method: 'POST',
            url: `/v1/ops/marketplace/manual-settle`,
            headers: {
              'Authorization': `Bearer ${TEST_TOKEN}`
            },
            payload: {
              checkout_session_id: checkoutId,
              payment_method: 'manual',
              payment_reference: `test-${randomUUID()}`
            }
          });

          if (manualSettleRes.statusCode !== 200) {
            console.log('✗ Failed to manually settle marketplace order:', manualSettleRes.statusCode);
            console.log('  Body:', manualSettleRes.body);
          } else {
            const settled = JSON.parse(manualSettleRes.body);
            const marketplaceOrderId = settled.data.order_id;

            const intents = db.prepare('SELECT * FROM print_fulfillment_queue WHERE marketplace_order_id = ?').all(marketplaceOrderId);
            if (intents.length >= 1 && intents[0].state === 'queued') {
              console.log('✓ Print fulfillment intent queued:', intents[0].intent_id);

              const issueIntentRes = await app.inject({
                method: 'POST',
                url: `/v1/lab/fulfillment-queue/${intents[0].intent_id}/issue`,
                headers: {
                  'Authorization': `Bearer ${LAB_TOKEN}`
                }
              });

              if (issueIntentRes.statusCode === 200) {
                const issued = JSON.parse(issueIntentRes.body);
                issuedQueueId = issued.data.issued_queue_id;
                issuedPrintOrderId = issued.data.issued_print_order_id;
                console.log('✓ Intent issued -> job created:', issuedQueueId);
              } else {
                console.log('✗ Failed to issue intent:', issueIntentRes.statusCode);
                console.log('  Body:', issueIntentRes.body);
              }
            } else {
              console.log('✗ Expected queued print fulfillment intent missing');
            }
          }
        }
      }
    }

    // Test 9: Reserve token
    console.log('\nTest 9: Reserve token...');
    const reserveRes = await app.inject({
      method: 'PATCH',
      url: `/v1/ops/tokens/${tokenId}/reserve`,
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      },
      payload: {
        status: 'reserved',
        owner_person_id: 'artist1'
      }
    });
    
    if (reserveRes.statusCode === 200) {
      const data = JSON.parse(reserveRes.body);
      console.log('✓ Token status updated to:', data.data.status);
    } else {
      console.log('✗ Failed to reserve token');
    }

    // Test 10: Create print order (fail-open when API unavailable)
    console.log('\nTest 10: Create print order (fail-open)...');
    process.env.PRINT_SUBMIT_MODE = 'api';
    delete process.env.INTERNAL_PRINT_API_URL;

    const orderId = `order-${randomUUID()}`;
    const orderRes = await app.inject({
      method: 'POST',
      url: '/v1/ops/print-orders',
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      },
      payload: {
        order_id: orderId,
        token_id: tokenId,
        requester_person_id: 'artist1',
        quantity: 2,
        print_size: '24x36',
        paper_type: 'fine_art_matte',
        finish: 'matte'
      }
    });
    
    if (orderRes.statusCode === 201) {
      const data = JSON.parse(orderRes.body);
      console.log('✓ Print order created (print_intent_created):', orderId);
      console.log('  Status:', data.data.status);
      console.log('  Warning:', data.data.warning);
    } else {
      console.log('✗ Failed to create print order:', orderRes.statusCode);
      console.log('  Body:', orderRes.body);
    }

    // Test 11: Create print order (queue mode) - now stays as intent unless anchored to a settled marketplace order
    console.log('\nTest 11: Create print order (queue mode)...');
    process.env.PRINT_SUBMIT_MODE = 'queue';
    const queuedOrderId = `order-${randomUUID()}`;
    const queuedRes = await app.inject({
      method: 'POST',
      url: '/v1/ops/print-orders',
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      },
      payload: {
        order_id: queuedOrderId,
        token_id: tokenId,
        requester_person_id: 'artist1',
        quantity: 1,
        print_size: '16x20',
        paper_type: 'fine_art_matte',
        finish: 'matte'
      }
    });

    if (queuedRes.statusCode === 201) {
      const data = JSON.parse(queuedRes.body);
      console.log('✓ Print order created (intent only):', queuedOrderId);
      console.log('  Status:', data.data.status);
      console.log('  Fulfillment ID:', data.data.fulfillment_order_id);
    } else {
      console.log('✗ Failed to create queued order:', queuedRes.statusCode);
      console.log('  Body:', queuedRes.body);
    }

    const dbRef = (app as any).db;
    // Test 12: Lab workflow (issued from marketplace intent)
    console.log('\nTest 12: Lab workflow (issued intent)...');
    if (!issuedQueueId || !issuedPrintOrderId) {
      console.log('✗ Missing issued job from intent; skipping lab workflow');
    } else {
      const claimRes = await app.inject({
        method: 'POST',
        url: `/v1/lab/queue/${issuedQueueId}/claim`,
        headers: {
          'Authorization': `Bearer ${LAB_TOKEN}`
        }
      });
      console.log('  Claim status:', claimRes.statusCode);

      const startPrintRes = await app.inject({
        method: 'POST',
        url: `/v1/lab/queue/${issuedQueueId}/start-printing`,
        headers: {
          'Authorization': `Bearer ${LAB_TOKEN}`
        }
      });
      console.log('  Start printing status:', startPrintRes.statusCode);

      const printedRes = await app.inject({
        method: 'POST',
        url: `/v1/lab/queue/${issuedQueueId}/mark-printed`,
        headers: {
          'Authorization': `Bearer ${LAB_TOKEN}`
        }
      });
      console.log('  Printed status:', printedRes.statusCode);

      const qcRes = await app.inject({
        method: 'POST',
        url: `/v1/lab/queue/${issuedQueueId}/qc-pass`,
        headers: {
          'Authorization': `Bearer ${LAB_TOKEN}`
        },
        payload: {
          notes: 'QC passed (integration test)'
        }
      });
      console.log('  QC pass status:', qcRes.statusCode);

      const packRes = await app.inject({
        method: 'POST',
        url: `/v1/lab/queue/${issuedQueueId}/pack`,
        headers: {
          'Authorization': `Bearer ${LAB_TOKEN}`
        }
      });
      console.log('  Pack status:', packRes.statusCode);

      const shipmentRes = await app.inject({
        method: 'POST',
        url: `/v1/lab/queue/${issuedQueueId}/create-shipment`,
        headers: {
          'Authorization': `Bearer ${LAB_TOKEN}`
        },
        payload: {
          carrier: 'UPS',
          tracking_number: 'TRACK123'
        }
      });
      console.log('  Shipment created status:', shipmentRes.statusCode);

      const shippedRes = await app.inject({
        method: 'POST',
        url: `/v1/lab/queue/${issuedQueueId}/mark-shipped`,
        headers: {
          'Authorization': `Bearer ${LAB_TOKEN}`
        }
      });
      console.log('  Shipped status:', shippedRes.statusCode);

      const completeRes = await app.inject({
        method: 'POST',
        url: `/v1/lab/queue/${issuedQueueId}/complete`,
        headers: {
          'Authorization': `Bearer ${LAB_TOKEN}`
        }
      });
      console.log('  Complete status:', completeRes.statusCode);

      const finalOrder = dbRef.prepare('SELECT * FROM print_orders WHERE order_id = ?').get(issuedPrintOrderId);
      console.log('  Final order status:', finalOrder?.status);
    }

    // Test 13: Schema validation failure
    console.log('\nTest 13: Test schema validation (invalid payload)...');
    const invalidRes = await app.inject({
      method: 'POST',
      url: '/v1/ops/master-assets',
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      },
      payload: {
        master_id: 'test-invalid',
        // Missing required fields
        asset_kind: 'invalid_type'
      }
    });
    
    if (invalidRes.statusCode === 400) {
      console.log('✓ Correctly rejected invalid payload');
    } else {
      console.log('✗ Should have rejected invalid payload, got:', invalidRes.statusCode);
    }

    // Test 12: Lifecycle transitions
    console.log('\nTest 12: Lifecycle transitions...');
    
    // Activate the master asset
    const activateRes = await app.inject({
      method: 'PATCH',
      url: `/v1/ops/master-assets/${masterId}/activate`,
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      },
      payload: {}
    });
    
    if (activateRes.statusCode === 200) {
      const data = JSON.parse(activateRes.body);
      console.log('✓ Master asset activated');
      console.log('  State:', data.data.state);
    } else {
      console.log('✗ Failed to activate master asset:', activateRes.statusCode);
    }

    // Test 13: Batch token minting
    console.log('\nTest 13: Batch token minting...');
    const tokenIds = [
      `token-${randomUUID()}`,
      `token-${randomUUID()}`,
      `token-${randomUUID()}`
    ];
    
    const batchMintRes = await app.inject({
      method: 'POST',
      url: '/v1/ops/tokens/batch',
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      },
      payload: {
        tokens: tokenIds.map((id, idx) => ({
          token_id: id,
          master_id: masterId,
          edition_type: 'limited',
          edition_size: 100,
          edition_number: idx + 10, // 10, 11, 12
          rights_tier: 'personal',
          price_usd: 500.00,
          royalty_percentage: 12.5
        }))
      }
    });
    
    if (batchMintRes.statusCode === 200) {
      const data = JSON.parse(batchMintRes.body);
      console.log('✓ Batch token minting completed');
      console.log('  Minted:', data.data.length, 'tokens');
    } else {
      console.log('✗ Failed to batch mint tokens:', batchMintRes.statusCode);
      console.log('  Body:', batchMintRes.body);
    }

    // Final metrics check
    console.log('\nFinal Test: Check updated metrics...');
    const finalMetricsRes = await app.inject({
      method: 'GET',
      url: '/metrics/json',
      headers: {
        'Authorization': `Bearer ${TEST_TOKEN}`
      }
    });
    
    if (finalMetricsRes.statusCode === 200) {
      const metrics = JSON.parse(finalMetricsRes.body);
      console.log('✓ Final metrics:');
      console.log('  Total requests:', metrics.metrics.requests.total);
      console.log('  Total mutations:', metrics.metrics.mutations.total);
      console.log('  Errors:', metrics.metrics.requests.errors);
    }

    console.log('\n✅ All tests completed!\n');
    
  } catch (error) {
    console.error('\n❌ Test suite failed:', error);
    process.exit(1);
  } finally {
    await app.close();
  }
}

// Run tests
runTests().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});
