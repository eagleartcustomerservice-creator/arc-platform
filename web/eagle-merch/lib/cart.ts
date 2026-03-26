export interface CartItem {
  templateId: string;
  productName: string;
  size: string;
  quantity: number;
  unitPriceCents: number;
  imageDataUrl: string | null;
  placementMode: 'fit' | 'fill' | 'custom';
  addedAt: string;
  zoneImages?: Record<string, string>;
}

const STORAGE_KEY = 'eagle_merch_cart';

export function getCart(): CartItem[] {
  if (typeof window === 'undefined') return [];
  try { return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '[]'); }
  catch { return []; }
}

function saveCart(items: CartItem[]) {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

export function addToCart(item: CartItem) {
  const cart = getCart();
  cart.push(item);
  saveCart(cart);
}

export function updateQuantity(templateId: string, size: string, quantity: number) {
  const cart = getCart().map(i =>
    i.templateId === templateId && i.size === size ? { ...i, quantity } : i,
  );
  saveCart(cart);
}

export function removeFromCart(templateId: string, size: string) {
  saveCart(getCart().filter(i => !(i.templateId === templateId && i.size === size)));
}

export function clearCart() {
  sessionStorage.removeItem(STORAGE_KEY);
}

export function getCartCount(): number {
  return getCart().reduce((s, i) => s + i.quantity, 0);
}

export function getCartTotal(): number {
  return getCart().reduce((s, i) => s + i.unitPriceCents * i.quantity, 0);
}
