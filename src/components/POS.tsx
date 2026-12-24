import React, { useState } from 'react';
import { ShoppingBag, Trash2, CheckCircle2 } from 'lucide-react';
import { MenuItem } from '../types';
import { formatCurrency, getPOSCategories, getPaymentMethods } from '../lib/storage';
import { useDataStore } from '../store/dataStore';
import { useUIStore } from '../store/uiStore';

interface POSProps {
  onAddMenuItem: (item: Partial<MenuItem>) => void;
  onRemoveMenuItem: (id: number) => void;
  onChargePOSOrder: (payload: any) => void;
}

export const POS: React.FC<POSProps> = ({
  onAddMenuItem,
  onRemoveMenuItem,
  onChargePOSOrder
}) => {
  const menuItems = useDataStore(s => s.menuItems);
  const folios = useDataStore(s => s.folios);
  const guests = useDataStore(s => s.guests);
  const rooms = useDataStore(s => s.rooms);
  const showToast = useUIStore(s => s.showToast);

  const posCategories = getPOSCategories();
  const paymentMethods = getPaymentMethods();

  const [cart, setCart] = useState<{ id: number; name: string; price: number; qty: number }[]>([]);
  const [targetFolioId, setTargetFolioId] = useState<number | ''>('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');

  // New Menu Item modal form
  const [newItemName, setNewItemName] = useState('');
  const [newItemCategory, setNewItemCategory] = useState(posCategories[0] || 'Food');
  const [newItemPrice, setNewItemPrice] = useState<number | string>('');

  const activeFolios = folios.filter(f => f.status === 'ACTIVE');

  const addToCart = (item: MenuItem) => {
    setCart(prev => {
      const existing = prev.find(i => i.id === item.id);
      if (existing) {
        return prev.map(i => (i.id === item.id ? { ...i, qty: i.qty + 1 } : i));
      }
      return [...prev, { id: item.id, name: item.name, price: item.price, qty: 1 }];
    });
  };

  const updateQty = (id: number, qty: number) => {
    if (qty <= 0) {
      removeFromCart(id);
      return;
    }
    setCart(prev => prev.map(i => (i.id === id ? { ...i, qty } : i)));
  };

  const removeFromCart = (id: number) => {
    setCart(prev => prev.filter(i => i.id !== id));
  };

  const cartTotal = cart.reduce((acc, item) => acc + item.price * item.qty, 0);

  const handleCheckoutOrder = () => {
    if (cart.length === 0) {
      showToast('Order cart is empty.', 'error');
      return;
    }

    onChargePOSOrder({
      cart,
      folioId: targetFolioId ? Number(targetFolioId) : null,
      paymentMethod,
      total: cartTotal
    });

    setCart([]);
  };

  const handleCreateMenuItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim() || !newItemPrice || Number(newItemPrice) <= 0) {
      showToast('Enter item name and valid price.', 'error');
      return;
    }

    onAddMenuItem({
      name: newItemName.trim(),
      category: newItemCategory,
      price: Number(newItemPrice)
    });

    setNewItemName('');
    setNewItemPrice('');
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="border-b border-[color:var(--border-beige-light)] pb-3">
        <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
          <ShoppingBag className="w-6 h-6 text-[color:var(--gold)]" />
          RESTAURANT & BAR POINT OF SALE
        </h1>
        <p className="text-xs text-gray-500 mt-0.5">Order processing, room folio charging, and walk-in sales</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Menu Categories */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white p-4 rounded-lg border border-[color:var(--border-beige)] shadow-sm space-y-4">
            <h3 className="font-semibold text-xs text-[color:var(--brand)]">Menu Items Directory</h3>

            {posCategories.map(cat => {
              const catItems = menuItems.filter(m => m.category === cat);
              if (catItems.length === 0) return null;

              return (
                <div key={cat} className="space-y-1">
                  <h4 className="font-bold text-xs text-[color:var(--brand)] uppercase bg-[color:var(--surface-cream)] p-1.5 rounded">{cat}</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {catItems.map(item => (
                      <div
                        key={item.id}
                        onClick={() => addToCart(item)}
                        className="p-2.5 border border-gray-200 rounded hover:border-[color:var(--gold)] hover:bg-[color:var(--surface-cream)] cursor-pointer transition-all flex flex-col justify-between"
                      >
                        <div className="font-semibold text-xs text-gray-800">{item.name}</div>
                        <div className="font-bold text-xs text-[color:var(--brand)] mt-1">{formatCurrency(item.price)}</div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Quick Add Menu Item Form */}
          <form onSubmit={handleCreateMenuItem} className="bg-white p-4 rounded-lg border border-[color:var(--border-beige)] text-xs space-y-2">
            <h4 className="font-semibold text-[color:var(--brand)]">Quick Add Menu Item</h4>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                placeholder="Item name"
                value={newItemName}
                onChange={e => setNewItemName(e.target.value)}
                className="p-1.5 border rounded"
              />
              <select
                value={newItemCategory}
                onChange={e => setNewItemCategory(e.target.value)}
                className="p-1.5 border rounded"
              >
                {posCategories.map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input
                type="number"
                placeholder="Price (₦)"
                value={newItemPrice}
                onChange={e => setNewItemPrice(e.target.value)}
                className="p-1.5 border rounded font-bold"
              />
            </div>
            <button type="submit" className="px-4 py-1.5 bg-[color:var(--brand)] text-white rounded font-bold hover:bg-[color:var(--brand-dark)]">
              Add to Menu
            </button>
          </form>
        </div>

        {/* Right Column: Active Cart & Checkout */}
        <div className="bg-white p-5 rounded-lg border border-[color:var(--border-beige)] shadow-sm space-y-4 text-xs">
          <h3 className="font-semibold text-xs text-[color:var(--brand)] border-b pb-2">Current Order Cart</h3>

          <div>
            <label className="block font-semibold text-gray-700 mb-1" htmlFor="pos-charge-to-guest-folio-or-wal-0">Charge to Guest Folio or Walk-in</label>
            <select id="pos-charge-to-guest-folio-or-wal-0"
              value={targetFolioId}
              onChange={e => setTargetFolioId(e.target.value ? Number(e.target.value) : '')}
              className="w-full p-2 border border-gray-300 rounded focus:border-[color:var(--gold)]"
            >
              <option value="">-- Walk-In Cash Sale --</option>
              {activeFolios.map(f => {
                const g = guests.find(gt => gt.id === f.guest_id);
                const r = rooms.find(rm => rm.id === f.room_id);
                return (
                  <option key={f.id} value={f.id}>
                    Rm {r ? r.room_number : '?'} — {g ? `${g.firstname} ${g.surname}` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {cart.length === 0 ? (
            <div className="p-8 text-center text-gray-500 border border-dashed rounded">
              Click menu items on the left to add to cart.
            </div>
          ) : (
            <div className="space-y-2">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-gray-500">
                    <th className="p-1 text-left">Item</th>
                    <th className="p-1 text-center">Qty</th>
                    <th className="p-1 text-right">Total</th>
                    <th className="p-1"></th>
                  </tr>
                </thead>
                <tbody>
                  {cart.map(i => (
                    <tr key={i.id} className="border-b">
                      <td className="p-1 font-medium">{i.name}</td>
                      <td className="p-1 text-center">
                        <input
                          type="number"
                          value={i.qty}
                          onChange={e => updateQty(i.id, Number(e.target.value))}
                          className="w-10 text-center border rounded p-0.5"
                        />
                      </td>
                      <td className="p-1 text-right font-semibold">{formatCurrency(i.price * i.qty)}</td>
                      <td className="p-1 text-right">
                        <button onClick={() => removeFromCart(i.id)} className="text-red-600">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-between items-center pt-2 font-bold text-sm text-[color:var(--brand)]">
                <span>Order Total:</span>
                <span>{formatCurrency(cartTotal)}</span>
              </div>
            </div>
          )}

          {!targetFolioId && (
            <div>
              <label className="block font-semibold text-gray-700 mb-1" htmlFor="pos-walk-in-payment-method-1">Walk-in Payment Method</label>
              <select id="pos-walk-in-payment-method-1"
                value={paymentMethod}
                onChange={e => setPaymentMethod(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded"
              >
                {paymentMethods.map(m => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
          )}

          <button
            onClick={handleCheckoutOrder}
            disabled={cart.length === 0}
            className="w-full py-2.5 bg-[color:var(--green)] hover:bg-[color:var(--green-dark)] disabled:opacity-50 text-white font-bold rounded shadow flex items-center justify-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" />
            {targetFolioId ? 'CHARGE TO FOLIO' : 'COMPLETE CASH SALE'}
          </button>
        </div>
      </div>
    </div>
  );
};
