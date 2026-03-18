'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { Product } from '@arc/shared/lib/types';

type StatusFilter = 'all' | 'active' | 'inactive' | 'archived';
type TypeFilter = 'all' | 'product' | 'service';
type SortField = 'name' | 'sku' | 'price' | 'qty' | 'date';
type SortDir = 'asc' | 'desc';

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    active: 'bg-emerald-500/10 text-emerald-400',
    inactive: 'bg-arc-bg-3 text-arc-text-3',
    archived: 'bg-red-500/10 text-red-400',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${map[status] ?? 'bg-arc-bg-3 text-arc-text-3'}`}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

function TypeBadge({ type }: { type: string }) {
  const map: Record<string, string> = {
    product: 'bg-blue-500/10 text-blue-500',
    service: 'bg-amber-500/10 text-amber-500',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${map[type] ?? 'bg-arc-bg-3 text-arc-text-3'}`}>
      {type.charAt(0).toUpperCase() + type.slice(1)}
    </span>
  );
}

function formatCents(cents: number) {
  return '$' + (cents / 100).toFixed(2);
}

function SortIcon({ field, activeField, dir }: { field: SortField; activeField: SortField; dir: SortDir }) {
  if (field !== activeField) {
    return (
      <svg className="w-3 h-3 ml-1 text-arc-text-3 opacity-40" viewBox="0 0 12 12" fill="currentColor">
        <path d="M6 2L9 5H3L6 2ZM6 10L3 7H9L6 10Z" />
      </svg>
    );
  }
  return (
    <svg className="w-3 h-3 ml-1 text-[#b17ce3]" viewBox="0 0 12 12" fill="currentColor">
      {dir === 'asc' ? <path d="M6 2L9 5H3L6 2Z" /> : <path d="M6 10L3 7H9L6 10Z" />}
    </svg>
  );
}

export default function ProductsPage() {
  const { isAuthenticated } = useAuth();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [search, setSearch] = useState('');
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const { data, isLoading, error } = useApi(
    () => (isAuthenticated ? api.adminProducts.list() : Promise.resolve(null)),
    [isAuthenticated],
  );

  const allProducts: Product[] = data?.data?.products ?? [];

  // Filtered + searched + sorted
  const filtered = useMemo(() => {
    let items = allProducts;

    if (typeFilter !== 'all') {
      items = items.filter((p) => p.type === typeFilter);
    }
    if (statusFilter !== 'all') {
      items = items.filter((p) => p.status === statusFilter);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      items = items.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.description ?? '').toLowerCase().includes(q),
      );
    }

    items = [...items].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'name':
          cmp = a.name.localeCompare(b.name);
          break;
        case 'sku':
          cmp = a.sku.localeCompare(b.sku);
          break;
        case 'price':
          cmp = a.unit_price_cents - b.unit_price_cents;
          break;
        case 'qty':
          cmp = a.quantity_on_hand - b.quantity_on_hand;
          break;
        case 'date':
          cmp = a.created_at.localeCompare(b.created_at);
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return items;
  }, [allProducts, typeFilter, statusFilter, search, sortField, sortDir]);

  // KPI calculations
  const totalItems = allProducts.length;
  const activeProducts = allProducts.filter((p) => p.type === 'product' && p.status === 'active').length;
  const activeServices = allProducts.filter((p) => p.type === 'service' && p.status === 'active').length;
  const lowStock = allProducts.filter(
    (p) => p.type === 'product' && p.is_trackable && p.quantity_on_hand <= p.reorder_point,
  ).length;
  const totalInventoryValue = allProducts
    .filter((p) => p.type === 'product')
    .reduce((sum, p) => sum + p.quantity_on_hand * p.cost_price_cents, 0);

  // Counts for tabs
  const typeCounts = {
    all: allProducts.length,
    product: allProducts.filter((p) => p.type === 'product').length,
    service: allProducts.filter((p) => p.type === 'service').length,
  };

  const statusCountsForType = useMemo(() => {
    const base = typeFilter === 'all' ? allProducts : allProducts.filter((p) => p.type === typeFilter);
    return {
      all: base.length,
      active: base.filter((p) => p.status === 'active').length,
      inactive: base.filter((p) => p.status === 'inactive').length,
      archived: base.filter((p) => p.status === 'archived').length,
    };
  }, [allProducts, typeFilter]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const typeTabs: { key: TypeFilter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'product', label: 'Products' },
    { key: 'service', label: 'Services' },
  ];

  const statusTabs: { key: StatusFilter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'active', label: 'Active' },
    { key: 'inactive', label: 'Inactive' },
    { key: 'archived', label: 'Archived' },
  ];

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8 flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold text-arc-text-1">Products & Services</h1>
          <p className="mt-2 text-arc-text-2">Manage your catalog of products and services</p>
        </div>
        <Link
          href="/products/new"
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          New Product
        </Link>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
        <div className="bg-arc-bg-2 rounded-xl p-5 border border-arc-bg-3">
          <p className="text-xs text-arc-text-3 uppercase tracking-wider">Total Items</p>
          <p className="mt-2 text-2xl font-bold text-arc-text-1 font-mono tabular-nums">{totalItems}</p>
        </div>
        <div className="bg-arc-bg-2 rounded-xl p-5 border border-arc-bg-3">
          <p className="text-xs text-arc-text-3 uppercase tracking-wider">Active Products</p>
          <p className="mt-2 text-2xl font-bold text-arc-text-1 font-mono tabular-nums">{activeProducts}</p>
        </div>
        <div className="bg-arc-bg-2 rounded-xl p-5 border border-arc-bg-3">
          <p className="text-xs text-arc-text-3 uppercase tracking-wider">Active Services</p>
          <p className="mt-2 text-2xl font-bold text-arc-text-1 font-mono tabular-nums">{activeServices}</p>
        </div>
        <div className="bg-arc-bg-2 rounded-xl p-5 border border-arc-bg-3">
          <p className="text-xs text-arc-text-3 uppercase tracking-wider">Low Stock</p>
          <p className="mt-2 text-2xl font-bold text-amber-400 font-mono tabular-nums">{lowStock}</p>
        </div>
        <div className="bg-arc-bg-2 rounded-xl p-5 border border-arc-bg-3">
          <p className="text-xs text-arc-text-3 uppercase tracking-wider">Total Inventory Value</p>
          <p className="mt-2 text-2xl font-bold text-[#b17ce3] font-mono tabular-nums">{formatCents(totalInventoryValue)}</p>
        </div>
      </div>

      {/* Search */}
      <div className="mb-6">
        <div className="relative">
          <svg
            className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-arc-text-3"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, SKU, description..."
            className="w-full pl-10 pr-4 py-2 bg-arc-bg-2 border border-arc-border-1 rounded-lg text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3]"
          />
        </div>
      </div>

      {/* Type Tabs */}
      <div className="flex gap-1 mb-4 border-b border-arc-bg-3">
        {typeTabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => { setTypeFilter(tab.key); setStatusFilter('all'); }}
            className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors ${
              typeFilter === tab.key
                ? 'text-[#b17ce3] border-b-2 border-[#b17ce3]'
                : 'text-arc-text-2 hover:text-arc-text-1'
            }`}
          >
            {tab.label}
            <span className="ml-1.5 text-xs text-arc-text-3">({typeCounts[tab.key]})</span>
          </button>
        ))}
      </div>

      {/* Status Tabs */}
      <div className="flex gap-1 mb-6">
        {statusTabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setStatusFilter(tab.key)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              statusFilter === tab.key
                ? 'bg-[#b17ce3]/10 text-[#b17ce3]'
                : 'text-arc-text-3 hover:text-arc-text-2 hover:bg-arc-bg-3/50'
            }`}
          >
            {tab.label}
            <span className="ml-1 text-arc-text-3">({statusCountsForType[tab.key]})</span>
          </button>
        ))}
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="text-center py-12 text-arc-text-3">Loading products...</div>
      ) : error ? (
        <div className="text-center py-12 text-red-400">Failed to load products</div>
      ) : filtered.length === 0 && allProducts.length === 0 ? (
        /* Empty state CTA */
        <div className="text-center py-16">
          <svg className="mx-auto w-12 h-12 text-arc-text-3 mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
          </svg>
          <h3 className="text-lg font-semibold text-arc-text-1 mb-2">No products yet</h3>
          <p className="text-sm text-arc-text-3 mb-6">Get started by adding your first product or service to the catalog.</p>
          <Link
            href="/products/new"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            Add Your First Product
          </Link>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 text-arc-text-3">No results match your filters</div>
      ) : (
        <div className="bg-arc-bg-2 rounded-xl border border-arc-bg-3 overflow-hidden">
          {/* Column Headers */}
          <div className="hidden lg:grid grid-cols-[1fr_100px_120px_90px_90px_80px_80px_80px] gap-0 border-b border-arc-bg-3 text-arc-text-3 text-xs uppercase tracking-wider">
            <button
              onClick={() => toggleSort('name')}
              className="flex items-center px-4 py-3 text-left hover:text-arc-text-2 transition-colors"
            >
              Name <SortIcon field="name" activeField={sortField} dir={sortDir} />
            </button>
            <button
              onClick={() => toggleSort('sku')}
              className="flex items-center px-4 py-3 text-left hover:text-arc-text-2 transition-colors"
            >
              SKU <SortIcon field="sku" activeField={sortField} dir={sortDir} />
            </button>
            <div className="flex items-center px-4 py-3 text-left">Category</div>
            <button
              onClick={() => toggleSort('price')}
              className="flex items-center px-4 py-3 text-right hover:text-arc-text-2 transition-colors"
            >
              Price <SortIcon field="price" activeField={sortField} dir={sortDir} />
            </button>
            <div className="flex items-center px-4 py-3 text-right">Cost</div>
            <button
              onClick={() => toggleSort('qty')}
              className="flex items-center px-4 py-3 text-right hover:text-arc-text-2 transition-colors"
            >
              Qty <SortIcon field="qty" activeField={sortField} dir={sortDir} />
            </button>
            <div className="flex items-center px-4 py-3 text-center">Status</div>
            <div className="flex items-center px-4 py-3 text-center">Type</div>
          </div>

          {/* Rows */}
          {filtered.map((product) => (
            <Link
              key={product.product_id}
              href={`/products/${product.product_id}`}
              className="grid grid-cols-1 lg:grid-cols-[1fr_100px_120px_90px_90px_80px_80px_80px] gap-0 border-b border-arc-bg-3 hover:bg-arc-bg-3/30 transition-colors cursor-pointer"
            >
              {/* Name + description */}
              <div className="px-4 py-3">
                <p className="text-sm font-medium text-arc-text-1 truncate">{product.name}</p>
                {product.description && (
                  <p className="text-xs text-arc-text-3 truncate mt-0.5">{product.description}</p>
                )}
              </div>

              {/* SKU */}
              <div className="px-4 py-3 flex items-center">
                <span className="font-mono text-xs text-arc-text-2">{product.sku}</span>
              </div>

              {/* Category */}
              <div className="px-4 py-3 flex items-center">
                <span className="text-xs text-arc-text-2 truncate">{product.category_name ?? '-'}</span>
              </div>

              {/* Price */}
              <div className="px-4 py-3 flex items-center justify-end">
                <span className="text-sm text-arc-text-1 font-mono tabular-nums">{formatCents(product.unit_price_cents)}</span>
              </div>

              {/* Cost */}
              <div className="px-4 py-3 flex items-center justify-end">
                <span className="text-sm text-arc-text-2 font-mono tabular-nums">{formatCents(product.cost_price_cents)}</span>
              </div>

              {/* Qty */}
              <div className="px-4 py-3 flex items-center justify-end">
                <span
                  className={`text-sm font-mono tabular-nums ${
                    product.type === 'product' && product.is_trackable && product.quantity_on_hand <= product.reorder_point
                      ? 'text-red-400 font-medium'
                      : 'text-arc-text-2'
                  }`}
                >
                  {product.type === 'product' ? product.quantity_on_hand : '-'}
                </span>
              </div>

              {/* Status */}
              <div className="px-4 py-3 flex items-center justify-center">
                <StatusBadge status={product.status} />
              </div>

              {/* Type */}
              <div className="px-4 py-3 flex items-center justify-center">
                <TypeBadge type={product.type} />
              </div>
            </Link>
          ))}

          {/* Result count */}
          <div className="px-4 py-3 text-xs text-arc-text-3 border-t border-arc-bg-3">
            Showing {filtered.length} of {allProducts.length} items
          </div>
        </div>
      )}
    </div>
  );
}
