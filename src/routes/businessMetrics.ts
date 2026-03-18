/**
 * Business Metrics Routes
 *
 * Provides business intelligence and KPI endpoints for:
 * - GMV tracking
 * - Conversion metrics
 * - Revenue breakdown
 * - Marketplace health
 * - Artist performance
 *
 * Authorization: Admin/operator only (configured in routeMap)
 */

import { FastifyPluginAsync } from 'fastify';
import BusinessMetricsService from '../services/businessMetrics.js';

const businessMetricsRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const metricsService = new BusinessMetricsService(db, fastify.log);

  /**
   * GET /ops/metrics/business
   * Get all business metrics
   */
  fastify.get('/ops/metrics/business', async (request, reply) => {
    const metrics = metricsService.getBusinessMetrics();

    return reply.send({
      ok: true,
      data: metrics,
    });
  });

  /**
   * GET /ops/metrics/gmv
   * Get GMV (Gross Merchandise Value) metrics
   */
  fastify.get('/ops/metrics/gmv', async (request, reply) => {
    const gmv = metricsService.getGMVMetrics();

    return reply.send({
      ok: true,
      data: {
        gmv,
        summary: {
          today: `$${gmv.today_usd.toFixed(2)}`,
          week: `$${gmv.week_usd.toFixed(2)}`,
          month: `$${gmv.month_usd.toFixed(2)}`,
          all_time: `$${gmv.all_time_usd.toFixed(2)}`,
        },
        timestamp: new Date().toISOString(),
      },
    });
  });

  /**
   * GET /ops/metrics/conversion
   * Get conversion rate metrics
   */
  fastify.get('/ops/metrics/conversion', async (request, reply) => {
    const conversion = metricsService.getConversionMetrics();

    return reply.send({
      ok: true,
      data: {
        conversion,
        summary: {
          cart_to_order: `${conversion.cart_to_order_rate}%`,
          listing_to_cart: `${conversion.listing_to_cart_rate}%`,
          aov: `$${conversion.avg_order_value_usd}`,
          items_per_order: conversion.avg_items_per_order.toFixed(2),
        },
        timestamp: new Date().toISOString(),
      },
    });
  });

  /**
   * GET /ops/metrics/revenue
   * Get revenue breakdown
   */
  fastify.get('/ops/metrics/revenue', async (request, reply) => {
    const revenue = metricsService.getRevenueMetrics();

    return reply.send({
      ok: true,
      data: {
        revenue,
        summary: {
          platform_fees: `$${revenue.platform_fees_usd.toFixed(2)}`,
          artist_royalties: `$${revenue.artist_royalties_usd.toFixed(2)}`,
          stripe_fees: `$${revenue.stripe_fees_usd.toFixed(2)}`,
          net_revenue: `$${revenue.net_revenue_usd.toFixed(2)}`,
        },
        timestamp: new Date().toISOString(),
      },
    });
  });

  /**
   * GET /ops/metrics/marketplace
   * Get marketplace health metrics
   */
  fastify.get('/ops/metrics/marketplace', async (request, reply) => {
    const marketplace = metricsService.getMarketplaceMetrics();

    return reply.send({
      ok: true,
      data: {
        marketplace,
        summary: {
          active_listings: marketplace.active_listings,
          total_tokens: marketplace.total_tokens_minted,
          listed_percent: `${marketplace.tokens_listed_percent}%`,
          avg_price: `$${marketplace.avg_listing_price_usd}`,
          top_sellers: marketplace.top_selling_tokens.length,
        },
        timestamp: new Date().toISOString(),
      },
    });
  });

  /**
   * GET /ops/metrics/artists
   * Get artist performance metrics
   */
  fastify.get('/ops/metrics/artists', async (request, reply) => {
    const artists = metricsService.getArtistMetrics();

    return reply.send({
      ok: true,
      data: {
        artists,
        summary: {
          active_artists: artists.active_artists,
          with_sales: artists.artists_with_sales,
          total_paid: `$${artists.total_artists_paid_usd.toFixed(2)}`,
          avg_earnings: `$${artists.avg_earnings_per_artist_usd.toFixed(2)}`,
          top_earners: artists.top_earning_artists.length,
        },
        timestamp: new Date().toISOString(),
      },
    });
  });

  /**
   * GET /ops/metrics/period
   * Get metrics for a specific period
   */
  fastify.get('/ops/metrics/period', async (request, reply) => {
    const query = request.query as any;
    const startDate = query.start || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const endDate = query.end || new Date().toISOString();

    const metrics = metricsService.getMetricsByPeriod(startDate, endDate);

    return reply.send({
      ok: true,
      data: metrics,
    });
  });

  /**
   * GET /ops/metrics/summary
   * Get quick summary of all metrics
   */
  fastify.get('/ops/metrics/summary', async (request, reply) => {
    const gmv = metricsService.getGMVMetrics();
    const conversion = metricsService.getConversionMetrics();
    const revenue = metricsService.getRevenueMetrics();
    const marketplace = metricsService.getMarketplaceMetrics();
    const artists = metricsService.getArtistMetrics();

    return reply.send({
      ok: true,
      data: {
        summary: {
          gmv_today: `$${gmv.today_usd.toFixed(2)}`,
          gmv_month: `$${gmv.month_usd.toFixed(2)}`,
          orders_today: gmv.orders_today,
          orders_month: gmv.orders_month,
          conversion_rate: `${conversion.cart_to_order_rate}%`,
          avg_order_value: `$${conversion.avg_order_value_usd}`,
          active_listings: marketplace.active_listings,
          active_artists: artists.active_artists,
          net_revenue: `$${revenue.net_revenue_usd.toFixed(2)}`,
        },
        timestamp: new Date().toISOString(),
      },
    });
  });
};

export default businessMetricsRoutes;
